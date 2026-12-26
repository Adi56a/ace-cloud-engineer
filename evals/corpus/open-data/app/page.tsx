'use client';
import { useEffect, useState } from 'react';

export default function Page() {
  const [notes, setNotes] = useState([]);
  useEffect(() => {
    fetch(`${process.env.API_HOST}/notes`).then((r) => r.json()).then(setNotes);
  });
  return <p>{notes.length}</p>;
}
