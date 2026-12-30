import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Icon } from "@/components/ui/Icon";
import { ICON } from "@/components/ui/icons";
import { useProjectsWords } from "@/components/admin/content/projectsWords";
import type { Project } from "@/content/schema";

/*
 * Which projects the home page shows: one button with the count, and a menu
 * with a checkbox per project. Any number can be picked. The menu stays open,
 * so several change in one visit; like every field of the form, the choice is
 * live once it is published.
 */
export function HomePicker({ items, onChange }: { items: readonly Project[]; onChange: (index: number, on: boolean) => void }) {
  const w = useProjectsWords();
  if (items.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="a-btn a-btn-ghost min-h-11 rounded-[var(--a-r-ctl)] md:min-h-8">
          <Icon icon={ICON.home} aria-hidden="true" />
          {w.homePick(items.filter((p) => p.home).length, items.length)}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" aria-label={w.home}>
        {items.map((p, i) => (
          <DropdownMenuCheckboxItem key={i} className="min-h-11 md:min-h-8" checked={p.home} onSelect={(e) => e.preventDefault()} onCheckedChange={(on) => onChange(i, on)}>
            <bdi>{p.title}</bdi>
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
