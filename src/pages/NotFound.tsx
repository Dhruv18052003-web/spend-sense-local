import { Link } from "react-router-dom";

export default function NotFound() {
  return (
    <section>
      <h2 className="mb-2 text-lg font-semibold">Page not found</h2>
      <Link to="/" className="underline">
        Back to Home
      </Link>
    </section>
  );
}
