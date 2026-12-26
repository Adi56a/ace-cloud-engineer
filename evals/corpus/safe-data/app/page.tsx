'use client';
import { useEffect, useState } from 'react';

export default function Page() {
  const [notes, setNotes] = useState([]);
  useEffect(() => {
    fetch(`${process.env.NEXT_PUBLIC_API_HOST}/notes`).then((r) => r.json()).then(setNotes).catch(console.error);
  }, []);
  try {
    localStorage.setItem('seen', '1');
  } catch {
    // Private browsing blocks storage; the page works without it.
  }
  return <p>{notes.length}</p>;
}
