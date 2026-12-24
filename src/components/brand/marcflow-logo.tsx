/** Official MarcFlow brand emblem ("M" with automation nodes). */
export function MarcFlowLogo({ className = "h-10 w-10" }: { className?: string }) {
    return (
        <img
            src="/marcflow-logo.png"
            alt="MarcFlow"
            className={`object-contain rounded-xl ${className}`}
        />
    );
}
