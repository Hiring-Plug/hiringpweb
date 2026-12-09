import { useState, useEffect, useCallback } from 'react';
import { FaBitcoin, FaEthereum, FaLayerGroup, FaGamepad, FaWallet, FaGlobe } from 'react-icons/fa';
import { supabase } from '../supabaseClient';
import { DataContext } from './useData';
import { sortJobsHotFirst } from '../utils/jobSorting';

const safeReadStorage = (key, fallback) => {
    try {
        const saved = localStorage.getItem(key);
        return saved ? JSON.parse(saved) : fallback;
    } catch {
        return fallback;
    }
};

const initialProjects = [
    {
        id: 'mock-1',
        company: 'DeFi Protocol X',
        logoIcon: 'FaBitcoin',
        logoUrl: '',
        website: 'https://example.com',
        contactEmail: 'contact@protocolx.com',
        notificationEmail: 'jobs@protocolx.com',
        role: 'Senior Rust Engineer',
        category: 'DeFi',
        location: 'Remote',
        type: 'Full-time',
        salary: '$120k - $180k',
        posted: '2 days ago',
        tags: ['Rust', 'Solana', 'Cryptography'],
        description: "We are building the next generation of decentralized exchanges. We need a Rust expert to optimize our matching engine and innovative AMM curves."
    },
    {
        id: 'mock-2',
        company: 'NFT Marketplace Y',
        logoIcon: 'FaEthereum',
        logoUrl: '',
        website: '',
        contactEmail: '',
        notificationEmail: '',
        role: 'Frontend Lead',
        category: 'NFT',
        location: 'Remote (US/EU)',
        type: 'Contract',
        salary: '$80 - $120 / hr',
        posted: '5 hours ago',
        tags: ['React', 'Web3.js', 'UI/UX'],
        description: "Leading the frontend architecture for a high-volume NFT marketplace. Experience with optimization and wallet integration is a must."
    },
    {
        id: 'mock-3',
        company: 'DAO Governance Z',
        logoIcon: 'FaGlobe',
        logoUrl: '',
        website: '',
        contactEmail: '',
        notificationEmail: '',
        role: 'Community Manager',
        category: 'DAO',
        location: 'Remote',
        type: 'Full-time',
        salary: '$60k - $90k + Tokens',
        posted: '1 week ago',
        tags: ['Discord', 'Governance', 'Marketing'],
        description: "Manage our global community of 50k+ members. You will oversee governance proposals, moderate discussions, and organize community calls."
    },
    {
        id: 'mock-4',
        company: 'Layer 2 Solution',
        logoIcon: 'FaLayerGroup',
        logoUrl: '',
        website: '',
        contactEmail: '',
        notificationEmail: '',
        role: 'Protocol Engineer',
        category: 'Infrastructure',
        location: 'Berlin / Remote',
        type: 'Full-time',
        salary: '$150k - $220k',
        posted: '3 days ago',
        tags: ['Go', 'ZK-Rollups', 'L2'],
        description: "Work on the protocol of our ZK-Rollup solution. Deep understanding of Ethereum Virtual Machine (EVM) and zero-knowledge proofs required."
    },
    {
        id: 'mock-5',
        company: 'Play-to-Earn Game',
        logoIcon: 'FaGamepad',
        logoUrl: '',
        website: '',
        contactEmail: '',
        notificationEmail: '',
        role: 'Unity Developer',
        category: 'GameFi',
        location: 'Remote (Asia)',
        type: 'Contract',
        salary: '$4k - $6k / mo',
        posted: 'Just now',
        tags: ['C#', 'Unity', 'Web3'],
        description: "Integrate blockchain mechanics into a AAA-quality Unity game. Wallet connection, asset minting, and on-chain state management."
    },
    {
        id: 'mock-6',
        company: 'Crypto Wallet App',
        logoIcon: 'FaWallet',
        logoUrl: '',
        website: '',
        contactEmail: '',
        notificationEmail: '',
        role: 'Mobile Developer',
        category: 'DeFi',
        location: 'London / Hybrid',
        type: 'Full-time',
        salary: '£80k - £110k',
        posted: '4 days ago',
        tags: ['React Native', 'Mobile Security'],
        description: "Build a non-custodial wallet with a focus on security and user experience. Biometrics, key management, and multi-chain support."
    }
];

const initialApplicants = [
    { id: 1, name: 'Alice Dev', email: 'alice@example.com', role: 'Frontend Developer', skill: 'React', status: 'New' },
    { id: 2, name: 'Bob Block', email: 'bob@example.com', role: 'Smart Contract Engineer', skill: 'Solidity', status: 'Interviewing' },
    { id: 3, name: 'Charlie Chain', email: 'charlie@example.com', role: 'Community Manager', skill: 'Marketing', status: 'In Review' },
];

export const DataProvider = ({ children }) => {
    const [localProjects, setLocalProjects] = useState(() => safeReadStorage('hp_projects', []));
    const [dbProjects, setDbProjects] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [applicants, setApplicants] = useState(() => safeReadStorage('hp_applicants', initialApplicants));

    const fetchDbProjects = useCallback(async () => {
        if (!supabase) {
            setLoading(false);
            return;
        }
        setLoading(true);
        setError(null);
        try {
            const { data: jobsData, error: jobsError } = await supabase
                .from('jobs')
                .select('*')
                .eq('status', 'open')
                .order('is_high_demand', { ascending: false, nullsFirst: false })
                .order('created_at', { ascending: false });

            if (jobsError) {
                console.error('Supabase Jobs Query Error:', jobsError);
                setError(jobsError.message);
                return;
            }

            if (!jobsData || jobsData.length === 0) {
                setDbProjects([]);
                return;
            }

            const mapped = jobsData.map(job => {
                const displayCompany = job.company || job.external_platform || 'Hiring Partner';

                return {
                    id: job.id,
                    project_id: job.project_id,
                    company: displayCompany,
                    logoIcon: 'FaGlobe',
                    logoUrl: job.logo_url || '',
                    website: job.website || '',
                    contactEmail: job.contactEmail || '',
                    notificationEmail: job.notificationEmail || '',
                    role: job.title,
                    category: job.category || 'Other',
                    location: job.location,
                    type: job.type,
                    salary: job.salary_range,
                    created_at: job.created_at,
                    posted: new Date(job.created_at).toLocaleDateString(),
                    tags: job.tags || [],
                    description: job.description,
                    requirements: job.requirements || '',
                    external_platform: job.external_platform || null,
                    external_apply_url: job.external_apply_url || null,
                    is_high_demand: !!job.is_high_demand,
                    clicks_count: job.clicks_count || 0
                };
            });

            mapped.sort(sortJobsHotFirst);
            setDbProjects(mapped);
        } catch (err) {
            console.error('Exception fetching jobs:', err);
            setError(err.message);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchDbProjects();
    }, [fetchDbProjects]);

    const projects = [...dbProjects, ...localProjects, ...initialProjects];

    useEffect(() => {
        try {
            localStorage.setItem('hp_projects', JSON.stringify(localProjects));
        } catch {
            // Ignore storage quota errors
        }
    }, [localProjects]);

    useEffect(() => {
        try {
            localStorage.setItem('hp_applicants', JSON.stringify(applicants));
        } catch {
            // Ignore storage quota errors
        }
    }, [applicants]);

    const addProject = (project) => {
        const newProject = { ...project, id: Date.now() };
        setLocalProjects(prev => [newProject, ...prev]);
    };

    const updateProject = (id, updatedProject) => {
        setLocalProjects(prev => prev.map(p => p.id === id ? { ...updatedProject, id } : p));
    };

    const deleteProject = (id) => {
        setLocalProjects(prev => prev.filter(p => p.id !== id));
    };

    const addApplicant = (applicant) => {
        const newApplicant = { ...applicant, id: Date.now(), status: 'New' };
        setApplicants(prev => [newApplicant, ...prev]);
    };

    const updateApplicant = (id, updatedApplicant) => {
        setApplicants(prev => prev.map(a => a.id === id ? { ...updatedApplicant, id } : a));
    };

    const deleteApplicant = (id) => {
        setApplicants(prev => prev.filter(a => a.id !== id));
    };

    const getIconComponent = (iconName) => {
        const icons = { FaBitcoin, FaEthereum, FaLayerGroup, FaGamepad, FaWallet, FaGlobe };
        const Icon = icons[iconName] || FaGlobe;
        return <Icon />;
    };

    return (
        <DataContext.Provider value={{
            projects,
            applicants,
            addProject,
            updateProject,
            deleteProject,
            addApplicant,
            updateApplicant,
            deleteApplicant,
            getIconComponent,
            refreshData: fetchDbProjects,
            loading,
            error
        }}>
            {children}
        </DataContext.Provider>
    );
};

export default DataContext;
