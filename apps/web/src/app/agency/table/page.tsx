'use client';

/** The salon list is the agency's first page; this address was used for an hour on 01/01/2027. */
import { useEffect } from 'react';

export default function TableMoved() { useEffect(() => { window.location.replace('/agency'); }, []); return null; }
