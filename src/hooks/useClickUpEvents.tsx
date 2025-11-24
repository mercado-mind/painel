import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

export interface ClickUpEvent {
  event: string;
  task_id: string;
  history_items: any[];
  task_data: any;
  webhook_id: string;
  timestamp: string;
}

export const useClickUpEvents = () => {
  const [events, setEvents] = useState<ClickUpEvent[]>([]);
  const [isConnected, setIsConnected] = useState(false);

  useEffect(() => {
    console.log('Setting up ClickUp events listener...');

    const channel = supabase.channel('clickup-events');

    channel
      .on('broadcast', { event: 'clickup-update' }, (payload) => {
        console.log('ClickUp event received:', payload);
        
        setEvents((prev) => [payload.payload, ...prev].slice(0, 50)); // Keep last 50 events
      })
      .subscribe((status) => {
        console.log('Channel subscription status:', status);
        setIsConnected(status === 'SUBSCRIBED');
      });

    return () => {
      console.log('Cleaning up ClickUp events listener');
      supabase.removeChannel(channel);
    };
  }, []);

  const clearEvents = () => setEvents([]);

  return { events, isConnected, clearEvents };
};
