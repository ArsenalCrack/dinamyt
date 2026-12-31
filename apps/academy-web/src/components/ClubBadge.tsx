'use client';

import { Avatar } from '@/components/Avatar';
import { useYo } from '@/components/PorteroAcademy';

/** El club abierto: su escudo y su nombre. */
export function ClubBadge() {
  const { club } = useYo();
  return (
    <span
      className="badge"
      style={{ gap: '0.45rem', padding: '0.25rem 0.7rem 0.25rem 0.3rem', textTransform: 'none' }}
    >
      <Avatar src={club.logoUrl} nombre={club.name} size={34} />
      <span style={{ fontSize: '0.78rem', letterSpacing: 0 }}>{club.name}</span>
    </span>
  );
}
