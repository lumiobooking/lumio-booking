'use client';

/** rt756 — the rollout's own page is now part of the home page; an address saved before still gets there. */
import { useEffect } from 'react';

export default function RolloutMoved() { useEffect(() => { window.location.replace('/agency#staff'); }, []); return null; }
