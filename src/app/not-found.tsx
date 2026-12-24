import Link from "next/link";
export default function NotFound() {
  return <main className="mx-auto max-w-xl px-6 py-24"><h1 className="title">That page isn&rsquo;t here</h1><p className="mt-4 text-soft">If you were looking at a meal, it was probably replaced by a newer plan.</p><Link href="/" className="btn btn-main mt-6">Go to today&rsquo;s meals</Link></main>;
}
