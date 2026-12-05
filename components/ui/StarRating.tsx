import React from "react";
import { FaRegStar, FaStar, FaStarHalfStroke } from "react-icons/fa6";

import { cn } from "@/lib/utils";

interface StarRatingProps {
    rating: number;
    maxRating?: number;
    size?: number;
    className?: string;
    activeColor?: string;
    inactiveColor?: string;
    interactive?: boolean;
    onRate?: (rating: number) => void;
    showText?: boolean;
}

const StarRating: React.FC<StarRatingProps> = ({
    rating,
    maxRating = 5,
    size = 18,
    className = "",
    activeColor = "text-foreground",
    inactiveColor = "text-muted-foreground/30",
    interactive = false,
    onRate,
    showText = false,
}) => {
    const [hoverRating, setHoverRating] = React.useState<number | null>(null);

    const displayRating = hoverRating !== null ? hoverRating : rating;

    const icons = Array.from({ length: maxRating }, (_, index) => {
        const i = index + 1;
        const isFull = i <= Math.floor(displayRating);
        const isHalf = !isFull && i <= Math.ceil(displayRating) && displayRating % 1 !== 0;
        if (isFull) return <FaStar aria-hidden="true" size={size} className={cn(activeColor, className)} />;
        if (isHalf) return <FaStarHalfStroke aria-hidden="true" size={size} className={cn(activeColor, className)} />;
        return <FaRegStar aria-hidden="true" size={size} className={cn(inactiveColor, className)} />;
    });

    const stars = interactive ? (
        <div role="radiogroup" aria-label="Rating" className="flex" onMouseLeave={() => setHoverRating(null)}>
            {icons.map((icon, index) => (
                <button
                    key={index}
                    type="button"
                    role="radio"
                    aria-checked={rating === index + 1}
                    aria-label={`${index + 1} out of ${maxRating}`}
                    onClick={() => onRate?.(index + 1)}
                    onMouseEnter={() => setHoverRating(index + 1)}
                    className="flex min-h-6 min-w-6 cursor-pointer items-center justify-center rounded-md border border-transparent transition-transform outline-none hover:scale-110 focus-visible:border-foreground"
                >
                    {icon}
                </button>
            ))}
        </div>
    ) : (
        <span role="img" aria-label={`Rated ${rating} out of ${maxRating}`} className="flex gap-0.5">
            {icons.map((icon, index) => <React.Fragment key={index}>{icon}</React.Fragment>)}
        </span>
    );

    return (
        <div className="flex items-center gap-1.5">
            {stars}
            {showText && (
                <span className="text-sm font-semibold text-foreground leading-none pt-0.5">
                    {rating.toFixed(1)}
                </span>
            )}
        </div>
    );
};

export default StarRating;

