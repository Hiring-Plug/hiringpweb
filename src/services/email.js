import { supabase } from '../supabaseClient';

export const sendEmailNotification = async ({ recipientUserId, template, data }) => {
    try {
        if (!supabase) return null;
        const { data: result, error } = await supabase.functions.invoke('send-email', {
            body: { recipientUserId, template, data }
        });

        if (error) throw error;
        return result;
    } catch (error) {
        console.error('Email service error details:', error);
        // Don't block UI flow if email fails
        return null;
    }
};

export const EMAIL_TEMPLATES = {
    NEW_MESSAGE: (_senderName, preview) => ({
        template: 'NEW_MESSAGE',
        data: { preview }
    }),
    NEW_APPLICATION: (jobTitle, _applicantName, jobId = null) => ({
        template: 'NEW_APPLICATION',
        data: { jobTitle, jobId }
    })
};
