import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";

export default function PublicNotFound() {
  return (
    <div className="wrap section">
      <p className="eyebrow eyebrow-line">404</p>
      <h1 className="display-2 mt-4">That page has moved or never existed.</h1>
      <p className="lead mt-4">
        Try the programme page for the curriculum and admission details, or read the latest news from
        the school.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link href="/" className={buttonVariants({ variant: "primary" })}>
          Back to home
        </Link>
        <Link href="/programme" className={buttonVariants({ variant: "outline" })}>
          Programme
        </Link>
        <Link href="/news" className={buttonVariants({ variant: "outline" })}>
          News
        </Link>
      </div>
    </div>
  );
}
