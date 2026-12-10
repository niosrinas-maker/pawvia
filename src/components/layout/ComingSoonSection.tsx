import { Link } from "@/i18n/navigation";
import { EmptyState } from "@/components/ui/EmptyState";

export function ComingSoonSection({
  title,
  description,
  backLabel,
}: {
  title: string;
  description: string;
  backLabel: string;
}) {
  return (
    <main className="mx-auto max-w-4xl px-4 py-14 sm:px-6 lg:px-8">
      <EmptyState
        title={title}
        description={description}
        action={
          <Link
            href="/"
            className="inline-flex h-11 items-center justify-center rounded-full bg-chocolate px-6 text-sm font-semibold text-cream shadow-paw-soft hover:bg-[#3a1d13]"
          >
            {backLabel}
          </Link>
        }
      />
    </main>
  );
}
