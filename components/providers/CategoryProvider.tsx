"use client";

import React, { createContext, useMemo, useState } from "react";

interface CategoryContextType {
    category: string;
    changeCategory: (cat: string) => void;
}

interface CategoryProviderProps {
    children: React.ReactNode;
}

const CategoryContext = createContext<CategoryContextType | null>(null);

// --- Provider ---

export const CategoryProvider: React.FC<CategoryProviderProps> = ({ children }) => {
    const [category, setCategory] = useState<string>("");

    const changeCategory = (cat: string) => {
        setCategory(cat);
    };

    const value = useMemo(() => ({
        category,
        changeCategory
    }), [category]);

    return (
        <CategoryContext.Provider value={value}>
            {children}
        </CategoryContext.Provider>
    );
};

// --- Hook ---

