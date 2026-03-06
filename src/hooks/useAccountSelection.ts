import { useState, useEffect } from "react";

// Simple event-based global state for selected account
// This allows the sidebar and pages to stay in sync

const STORAGE_KEY = "selected_owner_id";
const EVENT_NAME = "account-change";

export function useAccountSelection() {
    const [selectedOwnerId, setSelectedOwnerId] = useState<string | null>(() => {
        return localStorage.getItem(STORAGE_KEY);
    });

    useEffect(() => {
        const handleAccountChange = (event: CustomEvent<string | null>) => {
            setSelectedOwnerId(event.detail);
        };

        window.addEventListener(EVENT_NAME as any, handleAccountChange);
        return () => {
            window.removeEventListener(EVENT_NAME as any, handleAccountChange);
        };
    }, []);

    const setSelectedAccount = (ownerId: string | null) => {
        if (ownerId) {
            localStorage.setItem(STORAGE_KEY, ownerId);
        } else {
            localStorage.removeItem(STORAGE_KEY);
        }
        setSelectedOwnerId(ownerId);
        window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: ownerId }));
    };

    return { selectedOwnerId, setSelectedAccount };
}
