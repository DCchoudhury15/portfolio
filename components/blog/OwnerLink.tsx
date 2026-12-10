"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

/* An "Edit" or "Write" button that only the site's owner sees: always on this laptop, and on the
   live site once signed in to the editor. Everyone else gets nothing. */
export default function OwnerLink({ href, children, className = "dev-edit ui" }: { href: string; children: React.ReactNode; className?: string }) {
  const [owner, setOwner] = useState(false);
  useEffect(() => {
    let live = true;
    fetch("/api/blog-auth/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { editor: false }))
      .then((j) => { if (live) setOwner(!!j.editor); })
      .catch(() => {});
    return () => { live = false; };
  }, []);
  return owner ? <Link className={className} href={href}>{children}</Link> : null;
}
