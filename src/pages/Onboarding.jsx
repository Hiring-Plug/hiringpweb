import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/useAuth';
import { useToast } from '../context/useToast';
import { supabase } from '../supabaseClient';
import { extractCvText } from '../utils/cvExtractor';
import { calculateProfileCompletion, getFirstIncompleteStep } from '../utils/profileCompletion';
import { getPendingApply } from '../utils/pendingApply';
import Button from '../components/Button';
import logo from '../assets/banner-dark-transparent.png';
import {
    FaArrowLeft,
    FaArrowRight,
    FaCheck,
    FaCheckCircle,
    FaCloudUploadAlt,
    FaCoins,
    FaDiscord,
    FaFileAlt,
    FaGlobe,
    FaGraduationCap,
    FaImage,
    FaLinkedin,
    FaPlus,
    FaRocket,
    FaSpinner,
    FaTelegram,
    FaTimes,
    FaTrash,
    FaTwitter,
    FaUsers,
    FaChartLine,
    FaLayerGroup,
} from 'react-icons/fa';

const TALENT_STEPS = [
    { key: 'basic', label: 'Basic Info' },
    { key: 'cv', label: 'CV Upload' },
    { key: 'skills', label: 'Skills' },
    { key: 'experience', label: 'Experience' },
    { key: 'links', label: 'Links & Portfolio' },
    { key: 'review', label: 'Review' },
];

const PROJECT_STEPS = [
    { key: 'basic', label: 'Basic Info' },
    { key: 'metrics', label: 'Metrics & Links' },
    { key: 'review', label: 'Review' },
];

const SUGGESTED_SKILLS = [
    'Solidity',
    'Rust',
    'React',
    'TypeScript',
    'Smart Contracts',
    'DeFi',
    'UI/UX Design',
    'Product Management',
    'Community Management',
    'Growth Marketing',
    'Security Auditing',
    'Tokenomics',
];

const STAGE_OPTIONS = [
    'Idea / Pre-seed',
    'MVP / Testnet',
    'Live / Mainnet',
    'Growth / Scaling',
];

const TEAM_SIZE_OPTIONS = [
    '1-5',
    '6-15',
    '16-50',
    '51-200',
    '200+',
];

const EMPTY_FORM = {
    username: '',
    full_name: '',
    location: '',
    primary_skill: '',
    bio: '',
    avatar_url: '',
    website: '',
    skills: [],
    experience: [],
    education: [],
    services: '',
    tvl: '',
    funding: '',
    revenue: '',
    stage: '',
    team_size: '',
    social_links: {
        linkedin: '',
        twitter: '',
        telegram: '',
        discord: '',
    },
};

function isValidOptionalUrl(value) {
    if (!value || !value.trim()) return true;
    try {
        const normalized = value.trim().startsWith('http') ? value.trim() : `https://${value.trim()}`;
        new URL(normalized);
        return true;
    } catch {
        return false;
    }
}

const Onboarding = () => {
    const { user } = useAuth();
    const { showToast } = useToast();
    const navigate = useNavigate();

    const role = user?.user_metadata?.role === 'project' ? 'project' : 'talent';
    const isProject = role === 'project';
    const steps = isProject ? PROJECT_STEPS : TALENT_STEPS;

    const [currentStep, setCurrentStep] = useState(0);
    const [formData, setFormData] = useState(EMPTY_FORM);
    const [skillInput, setSkillInput] = useState('');
    const [errors, setErrors] = useState({});
    const [initializing, setInitializing] = useState(true);
    const [saveStatus, setSaveStatus] = useState('idle'); // 'idle' | 'saving' | 'saved' | 'error'
    const [uploadingAvatar, setUploadingAvatar] = useState(false);
    const [submitting, setSubmitting] = useState(false);

    // CV Upload & Parse Preview State (never autosaved until user confirms)
    const [cvFileName, setCvFileName] = useState('');
    const [parsingCv, setParsingCv] = useState(false);
    const [cvParseError, setCvParseError] = useState(null);
    const [parsedCvDraft, setParsedCvDraft] = useState(null); // { skills, experience, education }
    const [draftSkillInput, setDraftSkillInput] = useState('');

    const hasLoadedRef = useRef(false);
    const storageKey = user?.id ? `hp_onboarding_${user.id}` : null;

    // Load saved profile & local draft once on mount so user resumes where they left off
    useEffect(() => {
        if (!user?.id || !supabase || hasLoadedRef.current) return;
        let cancelled = false;

        const loadState = async () => {
            try {
                const { data: profile } = await supabase
                    .from('profiles')
                    .select('*')
                    .eq('id', user.id)
                    .maybeSingle();

                if (cancelled) return;

                let localDraft = null;
                if (storageKey) {
                    try {
                        const raw = localStorage.getItem(storageKey);
                        if (raw) localDraft = JSON.parse(raw);
                    } catch {
                        localDraft = null;
                    }
                }

                const dbOnboarding = profile?.custom_metrics?.onboarding;
                const isAlreadyCompleted =
                    user.user_metadata?.onboarding_completed === true ||
                    dbOnboarding?.completed === true;

                if (isAlreadyCompleted) {
                    navigate('/app/dashboard', { replace: true });
                    return;
                }

                const dbSkills = Array.isArray(profile?.skills)
                    ? profile.skills
                    : typeof profile?.skills === 'string'
                        ? profile.skills.split(',').map((s) => s.trim()).filter(Boolean)
                        : [];

                const merged = {
                    ...EMPTY_FORM,
                    username: profile?.username || user.user_metadata?.username || '',
                    full_name: profile?.full_name || user.user_metadata?.full_name || '',
                    location: profile?.location || user.user_metadata?.location || '',
                    primary_skill: profile?.primary_skill || user.user_metadata?.primary_skill || '',
                    bio: profile?.bio || '',
                    avatar_url: profile?.avatar_url || '',
                    website: profile?.website || '',
                    skills: dbSkills,
                    experience: Array.isArray(profile?.experience) ? profile.experience : [],
                    education: Array.isArray(profile?.custom_metrics?.education)
                        ? profile.custom_metrics.education
                        : [],
                    services: profile?.services || '',
                    tvl: profile?.tvl || '',
                    funding: profile?.funding || '',
                    revenue: profile?.custom_metrics?.revenue || '',
                    stage: profile?.custom_metrics?.stage || '',
                    team_size: profile?.custom_metrics?.team_size || '',
                    social_links: {
                        linkedin: profile?.social_links?.linkedin || '',
                        twitter: profile?.social_links?.twitter || '',
                        telegram: profile?.social_links?.telegram || '',
                        discord: profile?.social_links?.discord || '',
                    },
                    ...(localDraft?.formData || {}),
                };

                const firstMissingStep = getFirstIncompleteStep(merged, role, steps);
                const savedStep = Number.isInteger(localDraft?.currentStep)
                    ? localDraft.currentStep
                    : Number.isInteger(dbOnboarding?.current_step)
                        ? dbOnboarding.current_step
                        : firstMissingStep !== null
                            ? firstMissingStep
                            : steps.length - 1;

                const clampedStep = Math.max(0, Math.min(savedStep, steps.length - 1));
                setFormData(merged);
                setCurrentStep(clampedStep);
            } catch (err) {
                console.error('Failed to load onboarding state:', err);
            } finally {
                if (!cancelled) {
                    hasLoadedRef.current = true;
                    setInitializing(false);
                }
            }
        };

        loadState();
        return () => {
            cancelled = true;
        };
    }, [user?.id, navigate, storageKey, steps.length]);

    const persistProgress = useCallback(async (dataToSave, stepIndex, completed = false) => {
        if (!user || !supabase) return false;
        setSaveStatus('saving');

        if (storageKey) {
            try {
                localStorage.setItem(
                    storageKey,
                    JSON.stringify({
                        formData: dataToSave,
                        currentStep: stepIndex,
                        updatedAt: Date.now(),
                    }),
                );
            } catch {
                // Ignore storage quota errors
            }
        }

        try {
            const nowIso = new Date().toISOString();
            const customMetrics = {
                ...(isProject ? {
                    revenue: dataToSave.revenue.trim(),
                    stage: dataToSave.stage,
                    team_size: dataToSave.team_size,
                } : {
                    education: Array.isArray(dataToSave.education) ? dataToSave.education : [],
                }),
                onboarding: {
                    completed,
                    current_step: stepIndex,
                    role,
                    updated_at: nowIso,
                },
            };

            const profilePayload = {
                id: user.id,
                username: dataToSave.username.trim(),
                full_name: dataToSave.full_name.trim(),
                location: dataToSave.location.trim(),
                primary_skill: dataToSave.primary_skill.trim(),
                bio: dataToSave.bio.trim(),
                avatar_url: dataToSave.avatar_url || null,
                website: dataToSave.website.trim(),
                social_links: dataToSave.social_links,
                role,
                skills: isProject ? null : dataToSave.skills,
                experience: isProject ? null : dataToSave.experience,
                services: isProject ? dataToSave.services.trim() : null,
                tvl: isProject ? dataToSave.tvl.trim() : null,
                funding: isProject ? dataToSave.funding.trim() : null,
                custom_metrics: customMetrics,
                updated_at: nowIso,
            };

            const { error: dbError } = await supabase
                .from('profiles')
                .upsert(profilePayload, { onConflict: 'id' });

            if (dbError) throw dbError;

            await supabase.auth.updateUser({
                data: {
                    username: dataToSave.username.trim(),
                    full_name: dataToSave.full_name.trim(),
                    location: dataToSave.location.trim(),
                    primary_skill: dataToSave.primary_skill.trim(),
                    bio: dataToSave.bio.trim(),
                    website: dataToSave.website.trim(),
                    onboarding_completed: completed,
                    onboarding_step: stepIndex,
                },
            });

            if (completed && storageKey) {
                localStorage.removeItem(storageKey);
            }

            setSaveStatus('saved');
            return true;
        } catch (err) {
            console.error('Onboarding autosave error:', err);
            setSaveStatus('error');
            return false;
        }
    }, [user, storageKey, isProject, role]);

    // Silently mirror in-progress edits to localStorage without triggering DB saves while typing;
    // Supabase persistence happens when the user clicks Next, Back, or Complete Setup.
    useEffect(() => {
        if (!hasLoadedRef.current || initializing || !storageKey) return;
        try {
            localStorage.setItem(
                storageKey,
                JSON.stringify({
                    formData,
                    currentStep,
                    updatedAt: Date.now(),
                }),
            );
        } catch {
            // Ignore storage quota errors
        }
    }, [formData, currentStep, initializing, storageKey]);

    const updateField = (name, value) => {
        setFormData((prev) => ({ ...prev, [name]: value }));
        if (errors[name]) {
            setErrors((prev) => {
                const next = { ...prev };
                delete next[name];
                return next;
            });
        }
    };

    const updateSocial = (key, value) => {
        setFormData((prev) => ({
            ...prev,
            social_links: {
                ...prev.social_links,
                [key]: value,
            },
        }));
    };

    const addSkill = (rawSkill) => {
        const cleaned = rawSkill.trim();
        if (!cleaned) return;
        setFormData((prev) => {
            if (prev.skills.some((s) => s.toLowerCase() === cleaned.toLowerCase())) {
                return prev;
            }
            return { ...prev, skills: [...prev.skills, cleaned] };
        });
        setSkillInput('');
        if (errors.skills) {
            setErrors((prev) => {
                const next = { ...prev };
                delete next.skills;
                return next;
            });
        }
    };

    const removeSkill = (skillToRemove) => {
        setFormData((prev) => ({
            ...prev,
            skills: prev.skills.filter((s) => s !== skillToRemove),
        }));
    };

    const handleSkillKeyDown = (e) => {
        if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            addSkill(skillInput.replace(/,$/, ''));
        }
    };

    const handleAddExperience = () => {
        setFormData((prev) => ({
            ...prev,
            experience: [...prev.experience, { title: '', company: '', duration: '', description: '' }],
        }));
    };

    const handleExperienceChange = (index, field, value) => {
        setFormData((prev) => {
            const next = [...prev.experience];
            next[index] = { ...next[index], [field]: value };
            return { ...prev, experience: next };
        });
        if (errors.experience) {
            setErrors((prev) => {
                const next = { ...prev };
                delete next.experience;
                return next;
            });
        }
    };

    const handleRemoveExperience = (index) => {
        setFormData((prev) => {
            const next = [...prev.experience];
            next.splice(index, 1);
            return { ...prev, experience: next };
        });
    };

    const handleAvatarUpload = async (event) => {
        const file = event.target.files?.[0];
        if (!file || !user || !supabase) return;
        try {
            setUploadingAvatar(true);
            const ext = file.name.split('.').pop();
            const filePath = `${user.id}/${Date.now()}.${ext}`;
            const { error: uploadError } = await supabase.storage
                .from('avatars')
                .upload(filePath, file);
            if (uploadError) throw uploadError;

            const { data: { publicUrl } } = supabase.storage
                .from('avatars')
                .getPublicUrl(filePath);

            updateField('avatar_url', publicUrl);
            showToast('Image uploaded!', 'success');
        } catch (err) {
            showToast(err.message || 'Failed to upload image.', 'error');
        } finally {
            setUploadingAvatar(false);
        }
    };

    const handleAddEducation = () => {
        setFormData((prev) => ({
            ...prev,
            education: [...prev.education, { school: '', degree: '', dates: '' }],
        }));
    };

    const handleEducationChange = (index, field, value) => {
        setFormData((prev) => {
            const next = [...prev.education];
            next[index] = { ...next[index], [field]: value };
            return { ...prev, education: next };
        });
    };

    const handleRemoveEducation = (index) => {
        setFormData((prev) => {
            const next = [...prev.education];
            next.splice(index, 1);
            return { ...prev, education: next };
        });
    };

    const handleCvFileChange = async (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file || !supabase) return;

        setCvFileName(file.name);
        setCvParseError(null);
        setParsedCvDraft(null);
        setParsingCv(true);

        try {
            const extractedText = await extractCvText(file);
            const { data, error: fnError } = await supabase.functions.invoke('parse-cv', {
                body: { text: extractedText },
            });

            if (fnError) {
                let serverMsg = '';
                try {
                    if (fnError.context && typeof fnError.context.json === 'function') {
                        const parsedErr = await fnError.context.json();
                        serverMsg = parsedErr?.error || '';
                    }
                } catch {
                    // Ignore JSON parse failure
                }
                throw new Error(serverMsg || fnError.message || 'Could not parse your CV.');
            }

            if (data?.error || !data?.parsed) {
                throw new Error(data?.error || 'Could not extract structured details from your CV.');
            }

            // Store ONLY in temporary preview state — never autosave parsed data
            setParsedCvDraft({
                skills: Array.isArray(data.parsed.skills) ? data.parsed.skills : [],
                experience: Array.isArray(data.parsed.experience) ? data.parsed.experience : [],
                education: Array.isArray(data.parsed.education) ? data.parsed.education : [],
            });
        } catch (err) {
            console.error('CV parse error:', err);
            setCvParseError('cv parsing service temporarily unavailable');
        } finally {
            setParsingCv(false);
        }
    };

    const handleAddDraftSkill = (rawSkill) => {
        const cleaned = rawSkill.trim();
        if (!cleaned) return;
        setParsedCvDraft((prev) => {
            if (!prev) return prev;
            if (prev.skills.some((s) => s.toLowerCase() === cleaned.toLowerCase())) return prev;
            return { ...prev, skills: [...prev.skills, cleaned] };
        });
        setDraftSkillInput('');
    };

    const handleRemoveDraftSkill = (skillToRemove) => {
        setParsedCvDraft((prev) =>
            prev ? { ...prev, skills: prev.skills.filter((s) => s !== skillToRemove) } : prev,
        );
    };

    const handleDraftExperienceChange = (index, field, value) => {
        setParsedCvDraft((prev) => {
            if (!prev) return prev;
            const next = [...prev.experience];
            next[index] = { ...next[index], [field]: value };
            return { ...prev, experience: next };
        });
    };

    const handleRemoveDraftExperience = (index) => {
        setParsedCvDraft((prev) => {
            if (!prev) return prev;
            const next = [...prev.experience];
            next.splice(index, 1);
            return { ...prev, experience: next };
        });
    };

    const handleDraftEducationChange = (index, field, value) => {
        setParsedCvDraft((prev) => {
            if (!prev) return prev;
            const next = [...prev.education];
            next[index] = { ...next[index], [field]: value };
            return { ...prev, education: next };
        });
    };

    const handleRemoveDraftEducation = (index) => {
        setParsedCvDraft((prev) => {
            if (!prev) return prev;
            const next = [...prev.education];
            next.splice(index, 1);
            return { ...prev, education: next };
        });
    };

    const handleConfirmParsedCv = async () => {
        if (!parsedCvDraft) return;

        const mergedSkills = [...formData.skills];
        for (const s of parsedCvDraft.skills) {
            if (s.trim() && !mergedSkills.some((existing) => existing.toLowerCase() === s.trim().toLowerCase())) {
                mergedSkills.push(s.trim());
            }
        }

        const cleanedExp = parsedCvDraft.experience
            .filter((e) => e.title?.trim() || e.company?.trim())
            .map((e) => ({
                title: e.title?.trim() || '',
                company: e.company?.trim() || '',
                duration: e.duration?.trim() || '',
                description: e.description?.trim() || '',
            }));

        const cleanedEdu = parsedCvDraft.education
            .filter((e) => e.school?.trim() || e.degree?.trim())
            .map((e) => ({
                school: e.school?.trim() || '',
                degree: e.degree?.trim() || '',
                dates: e.dates?.trim() || '',
            }));

        const updatedForm = {
            ...formData,
            skills: mergedSkills,
            experience: cleanedExp.length > 0 ? cleanedExp : formData.experience,
            education: cleanedEdu.length > 0 ? cleanedEdu : formData.education,
        };

        const nextStep = Math.min(currentStep + 1, steps.length - 1);
        setFormData(updatedForm);
        setParsedCvDraft(null);
        setCurrentStep(nextStep);
        await persistProgress(updatedForm, nextStep, false);
        showToast('CV details applied! Review and refine your skills.', 'success');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const handleSkipCvStep = async () => {
        setParsedCvDraft(null);
        setCvParseError(null);
        const nextStep = Math.min(currentStep + 1, steps.length - 1);
        setCurrentStep(nextStep);
        await persistProgress(formData, nextStep, false);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const validateStep = (stepIndex) => {
        const stepKey = steps[stepIndex]?.key;
        const nextErrors = {};

        if (stepKey === 'basic') {
            if (!formData.full_name.trim()) {
                nextErrors.full_name = isProject ? 'Project name is required.' : 'Full name is required.';
            }
            if (!formData.username.trim()) {
                nextErrors.username = 'Username / handle is required.';
            }
            if (!formData.location.trim()) {
                nextErrors.location = isProject ? 'Country / headquarters is required.' : 'Country / location is required.';
            }
            if (!formData.primary_skill.trim()) {
                nextErrors.primary_skill = isProject ? 'Category / tagline is required.' : 'Headline / role is required.';
            }
            if (isProject && !formData.bio.trim()) {
                nextErrors.bio = 'Please add a short description about your project.';
            }
        }

        if (stepKey === 'skills') {
            if (formData.skills.length === 0) {
                nextErrors.skills = 'Add at least one skill to continue.';
            }
        }

        if (stepKey === 'experience') {
            const hasIncomplete = formData.experience.some(
                (exp) => !exp.title?.trim() || !exp.company?.trim(),
            );
            if (hasIncomplete) {
                nextErrors.experience = 'Each experience entry needs a job title and company (or remove empty entries).';
            }
        }

        if (stepKey === 'links') {
            if (!isValidOptionalUrl(formData.website)) {
                nextErrors.website = 'Please enter a valid URL (e.g. https://yoursite.com).';
            }
        }

        if (stepKey === 'metrics') {
            if (!formData.stage) {
                nextErrors.stage = 'Please select your project stage.';
            }
            if (!formData.team_size) {
                nextErrors.team_size = 'Please select your team size.';
            }
            if (!formData.funding.trim()) {
                nextErrors.funding = 'Please enter your funding status (e.g. Bootstrapped, Seed, Series A).';
            }
            if (!isValidOptionalUrl(formData.website)) {
                nextErrors.website = 'Please enter a valid website URL.';
            }
        }

        setErrors(nextErrors);
        return Object.keys(nextErrors).length === 0;
    };

    const handleNext = async () => {
        if (!validateStep(currentStep)) return;
        const nextStep = Math.min(currentStep + 1, steps.length - 1);
        setCurrentStep(nextStep);
        await persistProgress(formData, nextStep, false);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const handleBack = async () => {
        if (currentStep === 0) return;
        const prevStep = currentStep - 1;
        setErrors({});
        setCurrentStep(prevStep);
        await persistProgress(formData, prevStep, false);
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };

    const handleJumpToStep = async (targetIndex) => {
        if (targetIndex === currentStep) return;
        if (targetIndex > currentStep && !validateStep(currentStep)) return;
        setErrors({});
        setCurrentStep(targetIndex);
        await persistProgress(formData, targetIndex, false);
    };

    const handleComplete = async () => {
        for (let i = 0; i < steps.length - 1; i++) {
            if (!validateStep(i)) {
                setCurrentStep(i);
                showToast('Please complete the highlighted fields first.', 'error');
                return;
            }
        }

        setSubmitting(true);
        const ok = await persistProgress(formData, steps.length - 1, true);
        setSubmitting(false);

        if (ok) {
            const pending = getPendingApply();
            if (pending?.returnTo) {
                showToast('Profile setup complete! Returning you to the job.', 'success');
                navigate(pending.returnTo, { replace: true });
                return;
            }
            showToast('Profile setup complete! Welcome to Hiring Plug.', 'success');
            navigate('/app/dashboard', { replace: true });
        } else {
            showToast('Could not save your profile. Please try again.', 'error');
        }
    };

    if (initializing) {
        return (
            <div className="onboarding-loading">
                <FaSpinner className="spin" size={28} />
                <p>Loading your onboarding progress...</p>
                <style>{`
                    .onboarding-loading {
                        min-height: 100vh;
                        display: flex;
                        flex-direction: column;
                        align-items: center;
                        justify-content: center;
                        gap: 14px;
                        background: #000;
                        color: #ccc;
                    }
                    .spin { animation: spin 1s linear infinite; }
                    @keyframes spin { to { transform: rotate(360deg); } }
                `}</style>
            </div>
        );
    }

    const activeStepKey = steps[currentStep]?.key;
    const progressPercent = Math.round(((currentStep + 1) / steps.length) * 100);
    const { percentage: profileCompletion } = calculateProfileCompletion(formData, role);

    return (
        <div className="onboarding-page">
            <header className="onboarding-header">
                <Link to="/" className="brand-link">
                    <img src={logo} alt="Hiring Plug" />
                </Link>
                <div className="header-right">
                    <span className="completion-pill">Profile {profileCompletion}%</span>
                    <span className={`autosave-badge status-${saveStatus}`}>
                        {saveStatus === 'saving' && <><FaSpinner className="spin" /> Saving...</>}
                        {saveStatus === 'saved' && <><FaCheckCircle /> Saved</>}
                        {saveStatus === 'error' && 'Save failed'}
                        {saveStatus === 'idle' && (isProject ? 'Project Setup' : 'Talent Setup')}
                    </span>
                </div>
            </header>

            <main className="onboarding-main">
                {/* Progress Indicator */}
                <div className="progress-wrapper">
                    <div className="progress-meta">
                        <span>Step {currentStep + 1} of {steps.length}: <strong>{steps[currentStep].label}</strong></span>
                        <span>{progressPercent}%</span>
                    </div>
                    <div className="progress-track">
                        <div className="progress-fill" style={{ width: `${progressPercent}%` }} />
                    </div>
                    <div className="step-pills">
                        {steps.map((step, idx) => {
                            const isDone = idx < currentStep;
                            const isActive = idx === currentStep;
                            return (
                                <button
                                    key={step.key}
                                    type="button"
                                    className={`step-pill ${isActive ? 'active' : ''} ${isDone ? 'done' : ''}`}
                                    onClick={() => handleJumpToStep(idx)}
                                >
                                    <span className="pill-num">{isDone ? <FaCheck size={10} /> : idx + 1}</span>
                                    <span className="pill-label">{step.label}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Step Card */}
                <section className="wizard-card">
                    {/* STEP: BASIC INFO (Talent & Project) */}
                    {activeStepKey === 'basic' && (
                        <div className="step-body">
                            <h2>{isProject ? 'Tell us about your project' : 'Tell us about yourself'}</h2>
                            <p className="step-subtitle">
                                {isProject
                                    ? 'Set up your organization identity so talent can discover you.'
                                    : 'Start with the essentials for your public Web3 profile.'}
                            </p>

                            <div className="form-grid">
                                <div className="field">
                                    <label>{isProject ? 'Project / Company Name *' : 'Full Name *'}</label>
                                    <input
                                        value={formData.full_name}
                                        onChange={(e) => updateField('full_name', e.target.value)}
                                        placeholder={isProject ? 'e.g. Acme Protocol' : 'e.g. Alex Rivera'}
                                    />
                                    {errors.full_name && <span className="field-error">{errors.full_name}</span>}
                                </div>

                                <div className="field">
                                    <label>Username / Handle *</label>
                                    <input
                                        value={formData.username}
                                        onChange={(e) => updateField('username', e.target.value)}
                                        placeholder="satoshi"
                                    />
                                    {errors.username && <span className="field-error">{errors.username}</span>}
                                </div>

                                <div className="field">
                                    <label>{isProject ? 'Country / HQ *' : 'Country / Location *'}</label>
                                    <input
                                        value={formData.location}
                                        onChange={(e) => updateField('location', e.target.value)}
                                        placeholder="e.g. United States, Germany, Remote"
                                    />
                                    {errors.location && <span className="field-error">{errors.location}</span>}
                                </div>

                                <div className="field">
                                    <label>{isProject ? 'Category / Tagline *' : 'Headline / Role *'}</label>
                                    <input
                                        value={formData.primary_skill}
                                        onChange={(e) => updateField('primary_skill', e.target.value)}
                                        placeholder={isProject ? 'e.g. DeFi Lending Protocol' : 'e.g. Senior Solidity & Rust Engineer'}
                                    />
                                    {errors.primary_skill && <span className="field-error">{errors.primary_skill}</span>}
                                </div>
                            </div>

                            <div className="field">
                                <label>{isProject ? 'About Project *' : 'Bio'}</label>
                                <textarea
                                    rows={3}
                                    value={formData.bio}
                                    onChange={(e) => updateField('bio', e.target.value)}
                                    placeholder={isProject ? 'What are you building and who are you hiring?' : 'Briefly describe your Web3 background and what you are looking for...'}
                                />
                                {errors.bio && <span className="field-error">{errors.bio}</span>}
                            </div>

                            {isProject && (
                                <div className="field">
                                    <label>Services / Focus Areas</label>
                                    <input
                                        value={formData.services}
                                        onChange={(e) => updateField('services', e.target.value)}
                                        placeholder="e.g. DeFi, Layer 2, Smart Contract Security"
                                    />
                                </div>
                            )}

                            <div className="field">
                                <label>{isProject ? 'Project Logo' : 'Profile Avatar'} {uploadingAvatar && '(Uploading...)'}</label>
                                <div className="avatar-row">
                                    {formData.avatar_url && (
                                        <img src={formData.avatar_url} alt="Avatar preview" className="avatar-preview" />
                                    )}
                                    <label className="upload-btn">
                                        <FaImage /> {uploadingAvatar ? 'Uploading...' : 'Upload Image'}
                                        <input
                                            type="file"
                                            accept="image/*"
                                            onChange={handleAvatarUpload}
                                            disabled={uploadingAvatar}
                                            hidden
                                        />
                                    </label>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* TALENT STEP 2: CV UPLOAD */}
                    {activeStepKey === 'cv' && (
                        <div className="step-body">
                            <h2>Upload your CV (Optional)</h2>
                            <p className="step-subtitle">
                                Upload a PDF or Word (.docx) resume (max 50 MB) to prefill your skills, work experience, and education.
                            </p>

                            <label className={`cv-dropzone ${parsingCv ? 'is-loading' : ''}`}>
                                <div className="cv-drop-icon">
                                    {parsingCv ? <FaSpinner className="spin" size={26} /> : <FaCloudUploadAlt size={28} />}
                                </div>
                                <div className="cv-drop-text">
                                    <strong>
                                        {parsingCv
                                            ? `Reading ${cvFileName}...`
                                            : cvFileName
                                                ? `Selected: ${cvFileName} (click to replace)`
                                                : 'Click to upload your CV'}
                                    </strong>
                                    <span>PDF or DOCX • Up to 50 MB</span>
                                </div>
                                <input
                                    type="file"
                                    accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                                    onChange={handleCvFileChange}
                                    disabled={parsingCv}
                                    hidden
                                />
                            </label>

                            <p className="cv-consent">
                                <FaFileAlt size={12} /> We use your CV to fill your profile. Nothing is saved until you review and confirm below.
                            </p>

                            {cvParseError && (
                                <div className="cv-warning-box">
                                    <div>
                                        <strong>Could not parse cv automatically</strong>
                                        <p>{cvParseError}</p>
                                    </div>
                                    <Button type="button" variant="outline" size="sm" onClick={handleSkipCvStep}>
                                        Continue with Manual Entry
                                    </Button>
                                </div>
                            )}

                            {parsedCvDraft && (
                                <div className="cv-draft-panel">
                                    <div className="cv-draft-header">
                                        <div>
                                            <h3>Review & Edit Parsed Details</h3>
                                            <p>Fix anything that looks off, then click <strong>Confirm &amp; Prefill Profile</strong>.</p>
                                        </div>
                                    </div>

                                    {/* Editable Parsed Skills */}
                                    <div className="cv-draft-section">
                                        <h4>Extracted Skills ({parsedCvDraft.skills.length})</h4>
                                        <div className="skill-input-row">
                                            <input
                                                value={draftSkillInput}
                                                onChange={(e) => setDraftSkillInput(e.target.value)}
                                                onKeyDown={(e) => {
                                                    if (e.key === 'Enter' || e.key === ',') {
                                                        e.preventDefault();
                                                        handleAddDraftSkill(draftSkillInput.replace(/,$/, ''));
                                                    }
                                                }}
                                                placeholder="Add a missing skill..."
                                            />
                                            <Button type="button" variant="outline" size="sm" onClick={() => handleAddDraftSkill(draftSkillInput)}>
                                                <FaPlus /> Add
                                            </Button>
                                        </div>
                                        {parsedCvDraft.skills.length > 0 && (
                                            <div className="selected-skills">
                                                {parsedCvDraft.skills.map((skill) => (
                                                    <span key={skill} className="skill-chip">
                                                        {skill}
                                                        <button type="button" onClick={() => handleRemoveDraftSkill(skill)} aria-label={`Remove ${skill}`}>
                                                            <FaTimes size={10} />
                                                        </button>
                                                    </span>
                                                ))}
                                            </div>
                                        )}
                                    </div>

                                    {/* Editable Parsed Experience */}
                                    <div className="cv-draft-section">
                                        <h4>Extracted Work Experience ({parsedCvDraft.experience.length})</h4>
                                        {parsedCvDraft.experience.length === 0 ? (
                                            <p className="muted">No work experience detected.</p>
                                        ) : (
                                            <div className="experience-list">
                                                {parsedCvDraft.experience.map((exp, idx) => (
                                                    <div key={idx} className="exp-card">
                                                        <div className="form-grid">
                                                            <div className="field">
                                                                <label>Title</label>
                                                                <input
                                                                    value={exp.title}
                                                                    onChange={(e) => handleDraftExperienceChange(idx, 'title', e.target.value)}
                                                                />
                                                            </div>
                                                            <div className="field">
                                                                <label>Company</label>
                                                                <input
                                                                    value={exp.company}
                                                                    onChange={(e) => handleDraftExperienceChange(idx, 'company', e.target.value)}
                                                                />
                                                            </div>
                                                        </div>
                                                        <div className="field">
                                                            <label>Dates</label>
                                                            <input
                                                                value={exp.duration}
                                                                onChange={(e) => handleDraftExperienceChange(idx, 'duration', e.target.value)}
                                                            />
                                                        </div>
                                                        <button
                                                            type="button"
                                                            className="remove-exp-btn"
                                                            onClick={() => handleRemoveDraftExperience(idx)}
                                                        >
                                                            <FaTrash size={12} /> Remove
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>

                                    {/* Editable Parsed Education */}
                                    <div className="cv-draft-section">
                                        <h4>Extracted Education ({parsedCvDraft.education.length})</h4>
                                        {parsedCvDraft.education.length === 0 ? (
                                            <p className="muted">No education entries detected.</p>
                                        ) : (
                                            <div className="experience-list">
                                                {parsedCvDraft.education.map((edu, idx) => (
                                                    <div key={idx} className="exp-card">
                                                        <div className="form-grid">
                                                            <div className="field">
                                                                <label>School / University</label>
                                                                <input
                                                                    value={edu.school}
                                                                    onChange={(e) => handleDraftEducationChange(idx, 'school', e.target.value)}
                                                                />
                                                            </div>
                                                            <div className="field">
                                                                <label>Degree / Field</label>
                                                                <input
                                                                    value={edu.degree}
                                                                    onChange={(e) => handleDraftEducationChange(idx, 'degree', e.target.value)}
                                                                />
                                                            </div>
                                                        </div>
                                                        <div className="field">
                                                            <label>Dates</label>
                                                            <input
                                                                value={edu.dates}
                                                                onChange={(e) => handleDraftEducationChange(idx, 'dates', e.target.value)}
                                                            />
                                                        </div>
                                                        <button
                                                            type="button"
                                                            className="remove-exp-btn"
                                                            onClick={() => handleRemoveDraftEducation(idx)}
                                                        >
                                                            <FaTrash size={12} /> Remove
                                                        </button>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>

                                    <div className="cv-confirm-bar">
                                        <Button type="button" variant="outline" size="sm" onClick={() => setParsedCvDraft(null)}>
                                            Discard Parsed Data
                                        </Button>
                                        <Button type="button" variant="primary" size="sm" className="primary-next" onClick={handleConfirmParsedCv}>
                                            <FaCheck /> Confirm &amp; Prefill Profile
                                        </Button>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {/* TALENT STEP 3: SKILLS */}
                    {activeStepKey === 'skills' && (
                        <div className="step-body">
                            <h2>Your Skills & Expertise</h2>
                            <p className="step-subtitle">Add the tools, languages, or domains you specialize in.</p>

                            <div className="field">
                                <label>Add a Skill *</label>
                                <div className="skill-input-row">
                                    <input
                                        value={skillInput}
                                        onChange={(e) => setSkillInput(e.target.value)}
                                        onKeyDown={handleSkillKeyDown}
                                        placeholder="Type a skill and press Enter (e.g. Solidity)"
                                    />
                                    <Button type="button" variant="outline" onClick={() => addSkill(skillInput)}>
                                        <FaPlus /> Add
                                    </Button>
                                </div>
                                {errors.skills && <span className="field-error">{errors.skills}</span>}
                            </div>

                            {formData.skills.length > 0 && (
                                <div className="selected-skills">
                                    {formData.skills.map((skill) => (
                                        <span key={skill} className="skill-chip">
                                            {skill}
                                            <button type="button" onClick={() => removeSkill(skill)} aria-label={`Remove ${skill}`}>
                                                <FaTimes size={10} />
                                            </button>
                                        </span>
                                    ))}
                                </div>
                            )}

                            <div className="suggestions-block">
                                <span className="suggestions-label">Popular Web3 skills:</span>
                                <div className="suggestions-list">
                                    {SUGGESTED_SKILLS.filter(
                                        (s) => !formData.skills.some((existing) => existing.toLowerCase() === s.toLowerCase()),
                                    ).map((skill) => (
                                        <button
                                            key={skill}
                                            type="button"
                                            className="suggestion-pill"
                                            onClick={() => addSkill(skill)}
                                        >
                                            + {skill}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>
                    )}

                    {/* TALENT STEP 3: EXPERIENCE & CV PLACEHOLDER */}
                    {activeStepKey === 'experience' && (
                        <div className="step-body">
                            <div className="step-header-row">
                                <div>
                                    <h2>Work Experience & CV</h2>
                                    <p className="step-subtitle">Highlight your past roles and prepare your resume.</p>
                                </div>
                                <Button type="button" variant="outline" size="sm" onClick={handleAddExperience}>
                                    <FaPlus /> Add Role
                                </Button>
                            </div>

                            {errors.experience && <div className="banner-error">{errors.experience}</div>}

                            <div className="experience-list">
                                {formData.experience.length === 0 ? (
                                    <div className="empty-box">
                                        No experience added yet. Click <strong>+ Add Role</strong> if you want to include past positions, or continue to the next step.
                                    </div>
                                ) : (
                                    formData.experience.map((exp, idx) => (
                                        <div key={idx} className="exp-card">
                                            <div className="form-grid">
                                                <div className="field">
                                                    <label>Job Title *</label>
                                                    <input
                                                        value={exp.title}
                                                        onChange={(e) => handleExperienceChange(idx, 'title', e.target.value)}
                                                        placeholder="e.g. Smart Contract Engineer"
                                                    />
                                                </div>
                                                <div className="field">
                                                    <label>Company / Protocol *</label>
                                                    <input
                                                        value={exp.company}
                                                        onChange={(e) => handleExperienceChange(idx, 'company', e.target.value)}
                                                        placeholder="e.g. Uniswap Labs"
                                                    />
                                                </div>
                                            </div>
                                            <div className="field">
                                                <label>Duration</label>
                                                <input
                                                    value={exp.duration}
                                                    onChange={(e) => handleExperienceChange(idx, 'duration', e.target.value)}
                                                    placeholder="e.g. 2023 - Present"
                                                />
                                            </div>
                                            <div className="field">
                                                <label>Description</label>
                                                <textarea
                                                    rows={2}
                                                    value={exp.description}
                                                    onChange={(e) => handleExperienceChange(idx, 'description', e.target.value)}
                                                    placeholder="Key responsibilities and achievements..."
                                                />
                                            </div>
                                            <button
                                                type="button"
                                                className="remove-exp-btn"
                                                onClick={() => handleRemoveExperience(idx)}
                                            >
                                                <FaTrash size={12} /> Remove Role
                                            </button>
                                        </div>
                                    ))
                                )}
                            </div>

                            {/* Optional Education Section (prefilled from CV if confirmed) */}
                            <div className="step-header-row" style={{ marginTop: '10px' }}>
                                <div>
                                    <h3 style={{ margin: 0, fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                        <FaGraduationCap /> Education
                                    </h3>
                                </div>
                                <Button type="button" variant="outline" size="sm" onClick={handleAddEducation}>
                                    <FaPlus /> Add Education
                                </Button>
                            </div>

                            {formData.education.length > 0 && (
                                <div className="experience-list">
                                    {formData.education.map((edu, idx) => (
                                        <div key={idx} className="exp-card">
                                            <div className="form-grid">
                                                <div className="field">
                                                    <label>School / University</label>
                                                    <input
                                                        value={edu.school}
                                                        onChange={(e) => handleEducationChange(idx, 'school', e.target.value)}
                                                        placeholder="e.g. Stanford University"
                                                    />
                                                </div>
                                                <div className="field">
                                                    <label>Degree / Field</label>
                                                    <input
                                                        value={edu.degree}
                                                        onChange={(e) => handleEducationChange(idx, 'degree', e.target.value)}
                                                        placeholder="e.g. B.S. Computer Science"
                                                    />
                                                </div>
                                            </div>
                                            <div className="field">
                                                <label>Dates</label>
                                                <input
                                                    value={edu.dates}
                                                    onChange={(e) => handleEducationChange(idx, 'dates', e.target.value)}
                                                    placeholder="e.g. 2018 - 2022"
                                                />
                                            </div>
                                            <button
                                                type="button"
                                                className="remove-exp-btn"
                                                onClick={() => handleRemoveEducation(idx)}
                                            >
                                                <FaTrash size={12} /> Remove Education
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}

                    {/* TALENT STEP 4: LINKS & PORTFOLIO */}
                    {activeStepKey === 'links' && (
                        <div className="step-body">
                            <h2>Links & Portfolio</h2>
                            <p className="step-subtitle">Share where projects can see your work and reach you.</p>

                            <div className="field">
                                <label>Portfolio / Personal Website</label>
                                <div className="input-icon">
                                    <FaGlobe />
                                    <input
                                        value={formData.website}
                                        onChange={(e) => updateField('website', e.target.value)}
                                        placeholder="https://yourportfolio.xyz"
                                    />
                                </div>
                                {errors.website && <span className="field-error">{errors.website}</span>}
                            </div>

                            <div className="form-grid">
                                <div className="field">
                                    <label>Twitter / X</label>
                                    <div className="input-icon">
                                        <FaTwitter />
                                        <input
                                            value={formData.social_links.twitter}
                                            onChange={(e) => updateSocial('twitter', e.target.value)}
                                            placeholder="@handle or URL"
                                        />
                                    </div>
                                </div>
                                <div className="field">
                                    <label>LinkedIn</label>
                                    <div className="input-icon">
                                        <FaLinkedin />
                                        <input
                                            value={formData.social_links.linkedin}
                                            onChange={(e) => updateSocial('linkedin', e.target.value)}
                                            placeholder="https://linkedin.com/in/..."
                                        />
                                    </div>
                                </div>
                                <div className="field">
                                    <label>Telegram</label>
                                    <div className="input-icon">
                                        <FaTelegram />
                                        <input
                                            value={formData.social_links.telegram}
                                            onChange={(e) => updateSocial('telegram', e.target.value)}
                                            placeholder="@username"
                                        />
                                    </div>
                                </div>
                                <div className="field">
                                    <label>Discord</label>
                                    <div className="input-icon">
                                        <FaDiscord />
                                        <input
                                            value={formData.social_links.discord}
                                            onChange={(e) => updateSocial('discord', e.target.value)}
                                            placeholder="username or invite URL"
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* PROJECT STEP 2: FUNDING, REVENUE, STAGE, TEAM SIZE & LINKS */}
                    {activeStepKey === 'metrics' && (
                        <div className="step-body">
                            <h2>Project Metrics & Links</h2>
                            <p className="step-subtitle">Help candidates understand your traction, stage, and team.</p>

                            <div className="form-grid">
                                <div className="field">
                                    <label>Project Stage *</label>
                                    <div className="input-icon">
                                        <FaLayerGroup />
                                        <select
                                            value={formData.stage}
                                            onChange={(e) => updateField('stage', e.target.value)}
                                        >
                                            <option value="">Select stage...</option>
                                            {STAGE_OPTIONS.map((opt) => (
                                                <option key={opt} value={opt}>{opt}</option>
                                            ))}
                                        </select>
                                    </div>
                                    {errors.stage && <span className="field-error">{errors.stage}</span>}
                                </div>

                                <div className="field">
                                    <label>Team Size *</label>
                                    <div className="input-icon">
                                        <FaUsers />
                                        <select
                                            value={formData.team_size}
                                            onChange={(e) => updateField('team_size', e.target.value)}
                                        >
                                            <option value="">Select team size...</option>
                                            {TEAM_SIZE_OPTIONS.map((opt) => (
                                                <option key={opt} value={opt}>{opt} people</option>
                                            ))}
                                        </select>
                                    </div>
                                    {errors.team_size && <span className="field-error">{errors.team_size}</span>}
                                </div>

                                <div className="field">
                                    <label>Funding / Round *</label>
                                    <div className="input-icon">
                                        <FaRocket />
                                        <input
                                            value={formData.funding}
                                            onChange={(e) => updateField('funding', e.target.value)}
                                            placeholder="e.g. Bootstrapped, Seed ($2.5M), Series A"
                                        />
                                    </div>
                                    {errors.funding && <span className="field-error">{errors.funding}</span>}
                                </div>

                                <div className="field">
                                    <label>Revenue</label>
                                    <div className="input-icon">
                                        <FaChartLine />
                                        <input
                                            value={formData.revenue}
                                            onChange={(e) => updateField('revenue', e.target.value)}
                                            placeholder="e.g. Pre-revenue, $50k MRR, $1M ARR"
                                        />
                                    </div>
                                </div>

                                <div className="field">
                                    <label>TVL (Optional)</label>
                                    <div className="input-icon">
                                        <FaCoins />
                                        <input
                                            value={formData.tvl}
                                            onChange={(e) => updateField('tvl', e.target.value)}
                                            placeholder="e.g. $10M"
                                        />
                                    </div>
                                </div>

                                <div className="field">
                                    <label>Website</label>
                                    <div className="input-icon">
                                        <FaGlobe />
                                        <input
                                            value={formData.website}
                                            onChange={(e) => updateField('website', e.target.value)}
                                            placeholder="https://yourproject.xyz"
                                        />
                                    </div>
                                    {errors.website && <span className="field-error">{errors.website}</span>}
                                </div>

                                <div className="field">
                                    <label>Twitter / X</label>
                                    <div className="input-icon">
                                        <FaTwitter />
                                        <input
                                            value={formData.social_links.twitter}
                                            onChange={(e) => updateSocial('twitter', e.target.value)}
                                            placeholder="@project"
                                        />
                                    </div>
                                </div>

                                <div className="field">
                                    <label>Discord / Telegram</label>
                                    <div className="input-icon">
                                        <FaDiscord />
                                        <input
                                            value={formData.social_links.discord}
                                            onChange={(e) => updateSocial('discord', e.target.value)}
                                            placeholder="https://discord.gg/..."
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* REVIEW STEP (Talent & Project) */}
                    {activeStepKey === 'review' && (
                        <div className="step-body">
                            <h2>Review your profile</h2>
                            <p className="step-subtitle">Everything is saved automatically. Confirm your details below to launch your profile.</p>

                            <div className="review-sections">
                                <div className="review-card">
                                    <div className="review-card-head">
                                        <h4>Basic Info</h4>
                                        <button type="button" onClick={() => handleJumpToStep(0)}>Edit</button>
                                    </div>
                                    <div className="review-grid">
                                        <div><span>Name:</span> {formData.full_name || '—'}</div>
                                        <div><span>Handle:</span> @{formData.username || '—'}</div>
                                        <div><span>Country:</span> {formData.location || '—'}</div>
                                        <div><span>{isProject ? 'Category:' : 'Headline:'}</span> {formData.primary_skill || '—'}</div>
                                    </div>
                                    {formData.bio && <p className="review-bio">{formData.bio}</p>}
                                </div>

                                {!isProject ? (
                                    <>
                                        <div className="review-card">
                                            <div className="review-card-head">
                                                <h4>Skills</h4>
                                                <button type="button" onClick={() => handleJumpToStep(2)}>Edit</button>
                                            </div>
                                            <div className="review-tags">
                                                {formData.skills.map((s) => (
                                                    <span key={s} className="review-tag">{s}</span>
                                                ))}
                                            </div>
                                        </div>

                                        <div className="review-card">
                                            <div className="review-card-head">
                                                <h4>Experience ({formData.experience.length})</h4>
                                                <button type="button" onClick={() => handleJumpToStep(3)}>Edit</button>
                                            </div>
                                            {formData.experience.length === 0 ? (
                                                <p className="muted">No experience entries added.</p>
                                            ) : (
                                                <ul className="review-list">
                                                    {formData.experience.map((exp, idx) => (
                                                        <li key={idx}>
                                                            <strong>{exp.title}</strong> at {exp.company} {exp.duration ? `(${exp.duration})` : ''}
                                                        </li>
                                                    ))}
                                                </ul>
                                            )}
                                        </div>

                                        {formData.education.length > 0 && (
                                            <div className="review-card">
                                                <div className="review-card-head">
                                                    <h4>Education ({formData.education.length})</h4>
                                                    <button type="button" onClick={() => handleJumpToStep(3)}>Edit</button>
                                                </div>
                                                <ul className="review-list">
                                                    {formData.education.map((edu, idx) => (
                                                        <li key={idx}>
                                                            <strong>{edu.degree || 'Degree'}</strong> — {edu.school} {edu.dates ? `(${edu.dates})` : ''}
                                                        </li>
                                                    ))}
                                                </ul>
                                            </div>
                                        )}

                                        <div className="review-card">
                                            <div className="review-card-head">
                                                <h4>Links & Portfolio</h4>
                                                <button type="button" onClick={() => handleJumpToStep(4)}>Edit</button>
                                            </div>
                                            <div className="review-grid">
                                                <div><span>Website:</span> {formData.website || '—'}</div>
                                                <div><span>Twitter:</span> {formData.social_links.twitter || '—'}</div>
                                                <div><span>LinkedIn:</span> {formData.social_links.linkedin || '—'}</div>
                                                <div><span>Telegram:</span> {formData.social_links.telegram || '—'}</div>
                                            </div>
                                        </div>
                                    </>
                                ) : (
                                    <div className="review-card">
                                        <div className="review-card-head">
                                            <h4>Metrics & Links</h4>
                                            <button type="button" onClick={() => handleJumpToStep(1)}>Edit</button>
                                        </div>
                                        <div className="review-grid">
                                            <div><span>Stage:</span> {formData.stage || '—'}</div>
                                            <div><span>Team Size:</span> {formData.team_size || '—'}</div>
                                            <div><span>Funding:</span> {formData.funding || '—'}</div>
                                            <div><span>Revenue:</span> {formData.revenue || '—'}</div>
                                            <div><span>TVL:</span> {formData.tvl || '—'}</div>
                                            <div><span>Website:</span> {formData.website || '—'}</div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Navigation Footer */}
                    <div className="wizard-footer">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={handleBack}
                            disabled={currentStep === 0 || submitting}
                            className="nav-action-btn"
                        >
                            <FaArrowLeft /> Back
                        </Button>

                        {currentStep < steps.length - 1 ? (
                            <Button
                                type="button"
                                variant="primary"
                                onClick={handleNext}
                                className="nav-action-btn primary-next"
                            >
                                Next <FaArrowRight />
                            </Button>
                        ) : (
                            <Button
                                type="button"
                                variant="primary"
                                onClick={handleComplete}
                                disabled={submitting}
                                className="nav-action-btn primary-next"
                            >
                                {submitting ? 'Finishing...' : 'Complete Setup'} <FaCheck />
                            </Button>
                        )}
                    </div>
                </section>
            </main>

            <style>{`
                .onboarding-page {
                    min-height: 100vh;
                    background: #000;
                    color: #fff;
                    display: flex;
                    flex-direction: column;
                }
                .onboarding-header {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    padding: 18px 28px;
                    border-bottom: 1px solid #1c1c1c;
                    background: rgba(10, 10, 10, 0.9);
                    position: sticky;
                    top: 0;
                    z-index: 20;
                    backdrop-filter: blur(8px);
                }
                .brand-link img { height: 28px; }
                .header-right { display: flex; align-items: center; gap: 10px; }
                .completion-pill {
                    font-size: 0.8rem;
                    font-weight: 600;
                    padding: 6px 12px;
                    border-radius: 999px;
                    background: rgba(237, 80, 0, 0.14);
                    border: 1px solid rgba(237, 80, 0, 0.4);
                    color: #ffb088;
                }
                .autosave-badge {
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    font-size: 0.8rem;
                    padding: 6px 12px;
                    border-radius: 999px;
                    background: #141414;
                    border: 1px solid #2a2a2a;
                    color: #aaa;
                }
                .autosave-badge.status-saved { color: #4ade80; border-color: rgba(74, 222, 128, 0.3); }
                .autosave-badge.status-error { color: #f87171; border-color: rgba(248, 113, 113, 0.3); }
                .spin { animation: spin 1s linear infinite; }
                @keyframes spin { to { transform: rotate(360deg); } }

                .onboarding-main {
                    width: 100%;
                    max-width: 780px;
                    margin: 0 auto;
                    padding: 32px 20px 60px;
                    display: flex;
                    flex-direction: column;
                    gap: 24px;
                }

                .progress-wrapper { display: flex; flex-direction: column; gap: 12px; }
                .progress-meta {
                    display: flex;
                    justify-content: space-between;
                    font-size: 0.9rem;
                    color: #bbb;
                }
                .progress-meta strong { color: #fff; }
                .progress-track {
                    height: 6px;
                    background: #1b1b1b;
                    border-radius: 999px;
                    overflow: hidden;
                }
                .progress-fill {
                    height: 100%;
                    background: linear-gradient(90deg, var(--primary-orange), #ff7a33);
                    transition: width 0.25s ease;
                }
                .step-pills {
                    display: flex;
                    flex-wrap: wrap;
                    gap: 8px;
                }
                .step-pill {
                    display: inline-flex;
                    align-items: center;
                    gap: 7px;
                    padding: 6px 12px;
                    border-radius: 999px;
                    border: 1px solid #262626;
                    background: #0d0d0d;
                    color: #888;
                    font-size: 0.8rem;
                    cursor: pointer;
                    transition: all 0.2s;
                }
                .step-pill.active {
                    border-color: var(--primary-orange);
                    color: #fff;
                    background: rgba(237, 80, 0, 0.14);
                }
                .step-pill.done {
                    border-color: rgba(74, 222, 128, 0.35);
                    color: #4ade80;
                }
                .pill-num {
                    width: 18px;
                    height: 18px;
                    border-radius: 50%;
                    background: #1e1e1e;
                    display: inline-flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 0.72rem;
                    font-weight: 600;
                }
                .step-pill.active .pill-num { background: var(--primary-orange); color: #fff; }
                .step-pill.done .pill-num { background: rgba(74, 222, 128, 0.2); }

                .wizard-card {
                    background: #0d0d0d;
                    border: 1px solid #222;
                    border-radius: 18px;
                    padding: 28px;
                    display: flex;
                    flex-direction: column;
                    gap: 24px;
                }
                .step-body { display: flex; flex-direction: column; gap: 18px; }
                .step-body h2 { font-size: 1.5rem; margin: 0; color: #fff; }
                .step-subtitle { color: #999; font-size: 0.92rem; margin: -8px 0 4px; }
                .step-header-row {
                    display: flex;
                    justify-content: space-between;
                    align-items: flex-start;
                    gap: 12px;
                    flex-wrap: wrap;
                }

                .form-grid {
                    display: grid;
                    grid-template-columns: repeat(2, minmax(0, 1fr));
                    gap: 16px;
                }
                .field { display: flex; flex-direction: column; gap: 6px; }
                .field label { font-size: 0.82rem; color: #ccc; font-weight: 500; }
                .field input, .field textarea, .field select {
                    width: 100%;
                    background: #141414;
                    border: 1px solid #2c2c2c;
                    border-radius: 10px;
                    padding: 11px 14px;
                    color: #fff;
                    font-size: 0.92rem;
                    font-family: inherit;
                }
                .field input:focus, .field textarea:focus, .field select:focus {
                    outline: none;
                    border-color: var(--primary-orange);
                }
                .input-icon {
                    position: relative;
                    display: flex;
                    align-items: center;
                }
                .input-icon > svg {
                    position: absolute;
                    left: 13px;
                    color: #777;
                    pointer-events: none;
                }
                .input-icon input, .input-icon select {
                    padding-left: 38px;
                }
                .field-error { color: #f87171; font-size: 0.78rem; }
                .banner-error {
                    background: rgba(239, 68, 68, 0.12);
                    border: 1px solid #ef4444;
                    color: #fca5a5;
                    padding: 10px 14px;
                    border-radius: 10px;
                    font-size: 0.85rem;
                }

                .avatar-row { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
                .avatar-preview { width: 52px; height: 52px; border-radius: 50%; object-fit: cover; border: 1px solid #333; }
                .upload-btn {
                    display: inline-flex;
                    align-items: center;
                    gap: 8px;
                    padding: 9px 14px;
                    border-radius: 10px;
                    border: 1px dashed #444;
                    background: #151515;
                    color: #ddd;
                    font-size: 0.85rem;
                    cursor: pointer;
                }
                .upload-btn:hover { border-color: var(--primary-orange); color: #fff; }

                .skill-input-row { display: flex; gap: 10px; }
                .selected-skills { display: flex; flex-wrap: wrap; gap: 8px; }
                .skill-chip {
                    display: inline-flex;
                    align-items: center;
                    gap: 8px;
                    background: rgba(237, 80, 0, 0.16);
                    border: 1px solid var(--primary-orange);
                    color: #fff;
                    padding: 6px 12px;
                    border-radius: 999px;
                    font-size: 0.84rem;
                }
                .skill-chip button {
                    background: none;
                    border: none;
                    color: #ffb088;
                    cursor: pointer;
                    display: inline-flex;
                    padding: 0;
                }
                .suggestions-block { display: flex; flex-direction: column; gap: 8px; }
                .suggestions-label { font-size: 0.8rem; color: #888; }
                .suggestions-list { display: flex; flex-wrap: wrap; gap: 8px; }
                .suggestion-pill {
                    background: #161616;
                    border: 1px solid #2b2b2b;
                    color: #ccc;
                    padding: 6px 11px;
                    border-radius: 999px;
                    font-size: 0.8rem;
                    cursor: pointer;
                }
                .suggestion-pill:hover { border-color: var(--primary-orange); color: #fff; }

                .experience-list { display: flex; flex-direction: column; gap: 14px; }
                .empty-box {
                    padding: 18px;
                    border-radius: 12px;
                    background: #131313;
                    border: 1px dashed #2c2c2c;
                    color: #888;
                    font-size: 0.88rem;
                }
                .exp-card {
                    background: #131313;
                    border: 1px solid #262626;
                    border-radius: 12px;
                    padding: 16px;
                    display: flex;
                    flex-direction: column;
                    gap: 12px;
                }
                .remove-exp-btn {
                    align-self: flex-end;
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    background: none;
                    border: none;
                    color: #f87171;
                    font-size: 0.82rem;
                    cursor: pointer;
                }

                .cv-dropzone {
                    display: flex;
                    flex-direction: column;
                    align-items: center;
                    justify-content: center;
                    gap: 10px;
                    padding: 28px 20px;
                    border-radius: 14px;
                    border: 1.5px dashed rgba(237, 80, 0, 0.55);
                    background: rgba(237, 80, 0, 0.05);
                    cursor: pointer;
                    text-align: center;
                    transition: border-color 0.2s, background 0.2s;
                }
                .cv-dropzone:hover:not(.is-loading) {
                    border-color: var(--primary-orange);
                    background: rgba(237, 80, 0, 0.1);
                }
                .cv-dropzone.is-loading { opacity: 0.7; cursor: wait; }
                .cv-drop-icon { color: var(--primary-orange); }
                .cv-drop-text { display: flex; flex-direction: column; gap: 4px; }
                .cv-drop-text strong { font-size: 0.96rem; color: #fff; }
                .cv-drop-text span { font-size: 0.8rem; color: #999; }
                .cv-consent {
                    display: flex;
                    align-items: center;
                    gap: 8px;
                    font-size: 0.82rem;
                    color: #888;
                    margin: -6px 0 0;
                }
                .cv-warning-box {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    gap: 12px;
                    flex-wrap: wrap;
                    padding: 14px 16px;
                    border-radius: 12px;
                    background: rgba(245, 158, 11, 0.1);
                    border: 1px solid rgba(245, 158, 11, 0.45);
                    color: #fbbf24;
                }
                .cv-warning-box strong { display: block; font-size: 0.9rem; margin-bottom: 3px; }
                .cv-warning-box p { margin: 0; font-size: 0.83rem; color: #fde68a; }
                .cv-draft-panel {
                    display: flex;
                    flex-direction: column;
                    gap: 18px;
                    padding: 18px;
                    border-radius: 14px;
                    background: #121212;
                    border: 1px solid #2b2b2b;
                }
                .cv-draft-header h3 { margin: 0 0 4px; font-size: 1.08rem; color: #fff; }
                .cv-draft-header p { margin: 0; font-size: 0.84rem; color: #aaa; }
                .cv-draft-section { display: flex; flex-direction: column; gap: 10px; }
                .cv-draft-section h4 { margin: 0; font-size: 0.92rem; color: #ddd; }
                .cv-confirm-bar {
                    display: flex;
                    justify-content: flex-end;
                    gap: 10px;
                    flex-wrap: wrap;
                    padding-top: 10px;
                    border-top: 1px solid #242424;
                }

                .review-sections { display: flex; flex-direction: column; gap: 14px; }
                .review-card {
                    background: #131313;
                    border: 1px solid #242424;
                    border-radius: 12px;
                    padding: 16px;
                }
                .review-card-head {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    margin-bottom: 10px;
                }
                .review-card-head h4 { margin: 0; font-size: 0.95rem; color: #fff; }
                .review-card-head button {
                    background: none;
                    border: none;
                    color: var(--primary-orange);
                    font-size: 0.82rem;
                    cursor: pointer;
                    font-weight: 600;
                }
                .review-grid {
                    display: grid;
                    grid-template-columns: repeat(2, minmax(0, 1fr));
                    gap: 8px 16px;
                    font-size: 0.86rem;
                    color: #ddd;
                }
                .review-grid span { color: #888; margin-right: 4px; }
                .review-bio { margin: 10px 0 0; font-size: 0.86rem; color: #bbb; line-height: 1.5; }
                .review-tags { display: flex; flex-wrap: wrap; gap: 6px; }
                .review-tag {
                    background: #1e1e1e;
                    border: 1px solid #333;
                    padding: 4px 10px;
                    border-radius: 999px;
                    font-size: 0.8rem;
                    color: #eee;
                }
                .review-list { margin: 0; padding-left: 18px; color: #ddd; font-size: 0.86rem; }
                .review-list li + li { margin-top: 4px; }
                .muted { color: #777; font-size: 0.85rem; margin: 0; }

                .wizard-footer {
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    gap: 12px;
                    padding-top: 12px;
                    border-top: 1px solid #1f1f1f;
                }
                .nav-action-btn {
                    display: inline-flex !important;
                    align-items: center;
                    gap: 8px;
                    padding: 12px 20px !important;
                    border-radius: 10px !important;
                }
                .primary-next {
                    background: linear-gradient(135deg, var(--primary-orange) 0%, #ff6b1a 100%) !important;
                    border: none !important;
                    color: #fff !important;
                }

                @media (max-width: 640px) {
                    .onboarding-header { padding: 14px 16px; }
                    .onboarding-main { padding: 20px 14px 48px; }
                    .wizard-card { padding: 20px 16px; }
                    .form-grid, .review-grid { grid-template-columns: 1fr; }
                    .skill-input-row { flex-direction: column; }
                    .pill-label { display: none; }
                    .wizard-footer { flex-direction: column-reverse; }
                    .nav-action-btn { width: 100%; justify-content: center; }
                }
            `}</style>
        </div>
    );
};

export default Onboarding;
