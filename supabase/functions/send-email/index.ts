import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const DEFAULT_ALLOWED_ORIGINS = [
    "https://www.hiringplug.xyz",
    "https://hiringplug.xyz",
];
const LOCALHOST_ORIGIN_RE = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function getAllowedOrigins(): string[] {
    const extra = (Deno.env.get("ALLOWED_ORIGINS") || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    return [...DEFAULT_ALLOWED_ORIGINS, ...extra];
}

function getCorsHeaders(req: Request): Record<string, string> {
    const origin = req.headers.get("Origin");
    const allowed =
        origin && (LOCALHOST_ORIGIN_RE.test(origin) || getAllowedOrigins().includes(origin));
    return {
        "Access-Control-Allow-Origin": allowed ? origin! : DEFAULT_ALLOWED_ORIGINS[0],
        "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Vary": "Origin",
    };
}

function escapeHtml(input: unknown): string {
    return String(input ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function sanitizeInlineText(input: unknown, maxLen: number): string {
    return String(input ?? "")
        .replace(/[\r\n]+/g, " ")
        .trim()
        .slice(0, maxLen);
}

serve(async (req) => {
    const corsHeaders = getCorsHeaders(req);

    if (req.method === "OPTIONS") {
        return new Response("ok", { headers: corsHeaders });
    }

    if (req.method !== "POST") {
        return new Response(JSON.stringify({ error: "Method not allowed" }), {
            status: 405,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
    }

    try {
        const supabaseClient = createClient(
            Deno.env.get("SUPABASE_URL") ?? "",
            Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
        );

        // 1. Verify Authentication
        const authHeader = req.headers.get("Authorization");
        if (!authHeader?.startsWith("Bearer ")) {
            return new Response(JSON.stringify({ error: "Missing Authorization header" }), {
                status: 401,
                headers: { ...corsHeaders, "Content-Type": "application/json" },
            });
        }

        const token = authHeader.slice(7).trim();
        const { data: { user: authUser }, error: authError } = await supabaseClient.auth.getUser(token);
        if (authError || !authUser) {
            return new Response(JSON.stringify({ error: "Invalid or expired token" }), {
                status: 401,
                headers: { ...corsHeaders, "Content-Type": "application/json" },
            });
        }

        // 2. Parse & validate structured payload (no raw client HTML accepted)
        const body = await req.json();
        const { template, recipientUserId, data } = body || {};

        if (!recipientUserId || typeof recipientUserId !== "string" || !UUID_RE.test(recipientUserId)) {
            return new Response(JSON.stringify({ error: "Invalid recipientUserId" }), {
                status: 400,
                headers: { ...corsHeaders, "Content-Type": "application/json" },
            });
        }

        if (recipientUserId === authUser.id) {
            return new Response(JSON.stringify({ error: "Cannot send notification email to yourself" }), {
                status: 400,
                headers: { ...corsHeaders, "Content-Type": "application/json" },
            });
        }

        if (template !== "NEW_MESSAGE" && template !== "NEW_APPLICATION") {
            return new Response(JSON.stringify({ error: "Unsupported email template" }), {
                status: 400,
                headers: { ...corsHeaders, "Content-Type": "application/json" },
            });
        }

        // 3. Verify caller has a real relationship with the recipient before emailing
        if (template === "NEW_MESSAGE") {
            const { data: conv, error: convErr } = await supabaseClient
                .from("conversations")
                .select("id")
                .or(
                    `and(participant1_id.eq.${authUser.id},participant2_id.eq.${recipientUserId}),and(participant1_id.eq.${recipientUserId},participant2_id.eq.${authUser.id})`,
                )
                .limit(1)
                .maybeSingle();

            if (convErr || !conv) {
                return new Response(JSON.stringify({ error: "No conversation exists with recipient" }), {
                    status: 403,
                    headers: { ...corsHeaders, "Content-Type": "application/json" },
                });
            }

            // Skip email if recipient was active online within the last 2 minutes
            const { data: recipProfile } = await supabaseClient
                .from("profiles")
                .select("last_seen_at")
                .eq("id", recipientUserId)
                .maybeSingle();

            const lastSeenMs = recipProfile?.last_seen_at ? Date.parse(recipProfile.last_seen_at) : 0;
            const isRecentlyOnline =
                Boolean(data?.recipientOnline) ||
                (lastSeenMs > 0 && Date.now() - lastSeenMs < 2 * 60 * 1000);

            if (isRecentlyOnline) {
                return new Response(
                    JSON.stringify({ success: true, skipped: true, message: "Recipient is online" }),
                    { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
                );
            }
        } else if (template === "NEW_APPLICATION") {
            let appQuery = supabaseClient
                .from("applications")
                .select("id, job_title")
                .eq("applicant_id", authUser.id)
                .eq("project_id", recipientUserId)
                .limit(1);

            if (data?.jobId) {
                appQuery = appQuery.eq("job_id", data.jobId);
            }

            const { data: appRow, error: appErr } = await appQuery.maybeSingle();
            if (appErr || !appRow) {
                return new Response(JSON.stringify({ error: "No matching application found" }), {
                    status: 403,
                    headers: { ...corsHeaders, "Content-Type": "application/json" },
                });
            }
        }

        // 4. Resolve sender display name & recipient email securely on server
        const { data: senderProfile } = await supabaseClient
            .from("profiles")
            .select("username")
            .eq("id", authUser.id)
            .maybeSingle();

        const senderName = sanitizeInlineText(
            senderProfile?.username || authUser.user_metadata?.username || "A Hiring Plug member",
            80,
        );

        const { data: userData, error: userError } = await supabaseClient.auth.admin.getUserById(recipientUserId);
        if (userError || !userData?.user?.email) {
            return new Response(JSON.stringify({ error: "Recipient not found" }), {
                status: 404,
                headers: { ...corsHeaders, "Content-Type": "application/json" },
            });
        }

        const recipientEmail = userData.user.email;
        if (recipientEmail.endsWith("@wallet.local")) {
            return new Response(
                JSON.stringify({ success: true, skipped: true, message: "Recipient has no deliverable email" }),
                { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
            );
        }

        // 5. Render safe, escaped email content
        const appBaseUrl = Deno.env.get("APP_BASE_URL") || "https://www.hiringplug.xyz";
        let subject = "";
        let html = "";
        let text = "";

        if (template === "NEW_MESSAGE") {
            const preview = sanitizeInlineText(data?.preview || "Sent you a new message.", 300);
            subject = `New message from ${senderName}`;
            text = `${senderName} sent you a message on Hiring Plug:\n\n"${preview}"\n\nReply at ${appBaseUrl}/app/messages`;
            html = `
                <div style="font-family: sans-serif; color: #333;">
                    <h2>You have a new message</h2>
                    <p><strong>${escapeHtml(senderName)}</strong> sent you a message:</p>
                    <div style="background: #f5f5f5; padding: 15px; border-radius: 8px; margin: 15px 0;">
                        "${escapeHtml(preview)}"
                    </div>
                    <a href="${escapeHtml(appBaseUrl)}/app/messages" style="background: #ed5000; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; display: inline-block;">Reply Now</a>
                </div>
            `;
        } else {
            const jobTitle = sanitizeInlineText(data?.jobTitle || "your open role", 120);
            subject = `New Application for ${jobTitle}`;
            text = `${senderName} applied for ${jobTitle} on Hiring Plug.\n\nView application: ${appBaseUrl}/app/applications`;
            html = `
                <div style="font-family: sans-serif; color: #333;">
                    <h2>New Candidate!</h2>
                    <p><strong>${escapeHtml(senderName)}</strong> has applied for <strong>${escapeHtml(jobTitle)}</strong>.</p>
                    <a href="${escapeHtml(appBaseUrl)}/app/applications" style="background: #ed5000; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; display: inline-block;">View Application</a>
                </div>
            `;
        }

        const resendApiKey = Deno.env.get("RESEND_API_KEY");
        if (!resendApiKey) {
            console.log(`[MOCK EMAIL] Template=${template}, Subject=${subject}`);
            return new Response(
                JSON.stringify({ success: true, mock: true, message: "Mock email logged (Resend Key missing)" }),
                { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
            );
        }

        const fromAddress = Deno.env.get("RESEND_FROM_EMAIL") || "Hiring Plug <notifications@hiringplug.xyz>";
        const res = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${resendApiKey}`,
            },
            body: JSON.stringify({
                from: fromAddress,
                to: recipientEmail,
                subject,
                html,
                text,
            }),
        });

        const resendData = await res.json().catch(() => ({}));
        if (!res.ok) {
            console.error("Resend API error:", res.status, resendData);
            return new Response(JSON.stringify({ error: "Failed to deliver email" }), {
                status: 502,
                headers: { ...corsHeaders, "Content-Type": "application/json" },
            });
        }

        return new Response(JSON.stringify({ success: true, id: resendData?.id }), {
            status: 200,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "Email request failed";
        return new Response(JSON.stringify({ error: message }), {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
    }
});
