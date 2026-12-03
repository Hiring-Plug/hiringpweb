/**
 * Computes a profile completion percentage (0-100) from either onboarding formData
 * or a Supabase `profiles` row. Keep all scoring weights in this single function
 * so the formula can be refined in one place.
 */
export function calculateProfileCompletion(profile, role = 'talent') {
    if (!profile) {
        return { percentage: 0, missingFields: [] };
    }

    const isProject = (role || profile.role) === 'project';
    const hasText = (val) => typeof val === 'string' && val.trim().length > 0;

    const social = profile.social_links || {};
    const hasAnyLink =
        hasText(profile.website) ||
        hasText(social.twitter) ||
        hasText(social.linkedin) ||
        hasText(social.telegram) ||
        hasText(social.discord);

    const skillsList = Array.isArray(profile.skills)
        ? profile.skills
        : typeof profile.skills === 'string'
            ? profile.skills.split(',').map((s) => s.trim()).filter(Boolean)
            : [];

    const experienceList = Array.isArray(profile.experience) ? profile.experience : [];

    const checks = isProject
        ? [
            { label: 'Project name', weight: 15, done: hasText(profile.full_name) },
            { label: 'Handle', weight: 10, done: hasText(profile.username) },
            { label: 'Country / HQ', weight: 10, done: hasText(profile.location) },
            { label: 'Category / tagline', weight: 15, done: hasText(profile.primary_skill) },
            { label: 'About project', weight: 15, done: hasText(profile.bio) },
            { label: 'Project logo', weight: 5, done: hasText(profile.avatar_url) },
            { label: 'Project stage', weight: 10, done: hasText(profile.stage || profile.custom_metrics?.stage) },
            { label: 'Team size', weight: 10, done: hasText(profile.team_size || profile.custom_metrics?.team_size) },
            { label: 'Funding', weight: 5, done: hasText(profile.funding) },
            { label: 'Website or social link', weight: 5, done: hasAnyLink },
        ]
        : [
            { label: 'Full name', weight: 15, done: hasText(profile.full_name) },
            { label: 'Handle', weight: 10, done: hasText(profile.username) },
            { label: 'Country / location', weight: 10, done: hasText(profile.location) },
            { label: 'Headline / role', weight: 15, done: hasText(profile.primary_skill) },
            { label: 'Bio', weight: 10, done: hasText(profile.bio) },
            { label: 'Profile avatar', weight: 5, done: hasText(profile.avatar_url) },
            { label: 'Skills', weight: 15, done: skillsList.length > 0 },
            { label: 'Work experience', weight: 10, done: experienceList.length > 0 },
            { label: 'Portfolio or social link', weight: 10, done: hasAnyLink },
        ];

    const totalWeight = checks.reduce((sum, item) => sum + item.weight, 0);
    const earnedWeight = checks.reduce((sum, item) => sum + (item.done ? item.weight : 0), 0);
    const percentage = totalWeight > 0 ? Math.round((earnedWeight / totalWeight) * 100) : 0;
    const missingFields = checks.filter((item) => !item.done).map((item) => item.label);

    return { percentage, missingFields };
}

/**
 * Returns the first onboarding step index that is missing required data for an existing
 * or resuming user, or null if all required wizard steps are already filled.
 */
export function getFirstIncompleteStep(profile, role = 'talent', steps = []) {
    if (!profile) return 0;
    const isProject = (role || profile.role) === 'project';
    const hasText = (val) => typeof val === 'string' && val.trim().length > 0;

    const skillsList = Array.isArray(profile.skills)
        ? profile.skills
        : typeof profile.skills === 'string'
            ? profile.skills.split(',').map((s) => s.trim()).filter(Boolean)
            : [];

    const findStepIndex = (key, fallback) => {
        const idx = steps.findIndex((s) => s.key === key);
        return idx >= 0 ? idx : fallback;
    };

    const basicMissing =
        !hasText(profile.full_name) ||
        !hasText(profile.username) ||
        !hasText(profile.location) ||
        !hasText(profile.primary_skill) ||
        (isProject && !hasText(profile.bio));

    if (basicMissing) {
        return findStepIndex('basic', 0);
    }

    if (isProject) {
        const stage = profile.stage || profile.custom_metrics?.stage;
        const teamSize = profile.team_size || profile.custom_metrics?.team_size;
        if (!hasText(stage) || !hasText(teamSize) || !hasText(profile.funding)) {
            return findStepIndex('metrics', 1);
        }
        return null;
    }

    if (skillsList.length === 0) {
        return findStepIndex('skills', 2);
    }

    return null;
}

export function hasMissingWizardSteps(profile, role = 'talent') {
    return getFirstIncompleteStep(profile, role) !== null;
}
