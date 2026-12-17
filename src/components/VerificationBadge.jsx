import { FaShieldAlt } from 'react-icons/fa';
import Badge from './Badge';
import { getProvidedChecks } from '../config/verificationConfig';

/**
 * Renders verification indicators for profiles.
 * - Unverified project profiles show NO badge and no wording implying verification.
 * - When checks are provided, shows a badge listing provided checks (Domain, X, Founder, Contract).
 * - When status === 'verified', also shows the gold checkmark (goldcmk).
 * - For talent accounts: preserves the existing blue checkmark.
 */
const VerificationBadge = ({
    isProject,
    verification,
    goldcmkSrc,
    blucmkSrc,
}) => {
    if (!isProject) {
        return (
            <img
                src={blucmkSrc}
                alt="Verified"
                className="hp-verified-icon"
                title="Verified Talent"
            />
        );
    }

    const isVerified = verification?.status === 'verified';
    const providedChecks = getProvidedChecks(verification);

    if (!isVerified && providedChecks.length === 0) {
        return null;
    }

    return (
        <>
            {isVerified && (
                <img
                    src={goldcmkSrc}
                    alt="Verified Project"
                    className="hp-verified-icon"
                    title="Verified Project"
                />
            )}

            {providedChecks.length > 0 ? (
                <Badge
                    variant={isVerified ? 'success' : 'orange'}
                    title={`Provided checks: ${providedChecks.map((c) => c.shortLabel).join(', ')}`}
                >
                    <FaShieldAlt size={10} />
                    {isVerified ? 'Verified: ' : 'Checks: '}
                    {providedChecks.map((c) => c.shortLabel).join(' · ')}
                </Badge>
            ) : (
                <Badge variant="success">
                    <FaShieldAlt size={10} />
                    Verified Project
                </Badge>
            )}
        </>
    );
};

export default VerificationBadge;
