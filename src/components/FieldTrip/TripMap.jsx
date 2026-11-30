// Live map of one field trip, for daycare staff (directors see every trip their daycare has out).
import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { MapView } from './ParentFollowUs';

export default function TripMap({ sessionId }) {
  const [locations, setLocations] = useState([]);

  useEffect(() => {
    if (!sessionId) return;
    let live = true;
    supabase.from('field_trip_locations').select('*').eq('session_id', sessionId)
      .order('created_at', { ascending: true })
      .then(({ data }) => { if (live) setLocations(data || []); });
    const ch = supabase.channel(`trip-map-${sessionId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'field_trip_locations', filter: `session_id=eq.${sessionId}` },
        (p) => setLocations(prev => [...prev, p.new]))
      .subscribe();
    return () => { live = false; ch.unsubscribe(); };
  }, [sessionId]);

  const current = locations.length ? locations[locations.length - 1] : null;
  if (!current) return <div style={{ padding: '18px 14px', fontSize: 12, color: 'var(--text-faint)', textAlign: 'center' }}>Waiting for the first location…</div>;
  return (
    <div>
      <MapView locations={locations} currentLocation={current}/>
      <div style={{ fontSize: 11, color: 'var(--text-faint)', padding: '6px 12px' }}>
        Last update {new Date(current.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
        {current.accuracy ? ` · ±${Math.round(current.accuracy)} m` : ''}
      </div>
    </div>
  );
}
