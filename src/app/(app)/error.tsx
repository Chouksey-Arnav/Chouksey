"use client";
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return <section className="max-w-xl"><h1 className="title">That didn&rsquo;t load</h1><p className="mt-4 text-soft">Your meals and lists are safe. Check the internet connection, then try again.</p><button className="btn btn-main mt-6" onClick={reset}>Try again</button></section>;
}
