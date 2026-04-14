import { useState, useEffect } from "react";

// Simple event-based global state for selected account
// This allows the sidebar and pages to stay in sync

const STORAGE_KEY = "selected_owner_id";
const ML_USER_ID_KEY = "selected_ml_user_id";
const EVENT_NAME = "account-change";

export function useAccountSelection() {
    const [selectedOwnerId, setSelectedOwnerId] = useState<string | null>(() => {
        return localStorage.getItem(STORAGE_KEY);
    });
    
    const [selectedMLUserId, setSelectedMLUserId] = useState<string | null>(() => {
        return localStorage.getItem(ML_USER_ID_KEY);
    });

    useEffect(() => {
        const handleAccountChange = (event: CustomEvent<{ownerId: string | null, mlUserId: string | null}>) => {
            setSelectedOwnerId(event.detail.ownerId);
            setSelectedMLUserId(event.detail.mlUserId);
        };

        window.addEventListener(EVENT_NAME as any, handleAccountChange);
        return () => {
            window.removeEventListener(EVENT_NAME as any, handleAccountChange);
        };
    }, []);

    const setSelectedAccount = (ownerId: string | null, mlUserId: string | null = null) => {
        if (ownerId) {
            localStorage.setItem(STORAGE_KEY, ownerId);
        } else {
            localStorage.removeItem(STORAGE_KEY);
        }
        
        if (mlUserId) {
            localStorage.setItem(ML_USER_ID_KEY, mlUserId);
        } else {
            localStorage.removeItem(ML_USER_ID_KEY);
        }

        setSelectedOwnerId(ownerId);
        setSelectedMLUserId(mlUserId);
        window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: { ownerId, mlUserId } }));
    };

    return { selectedOwnerId, selectedMLUserId, setSelectedAccount };
}
