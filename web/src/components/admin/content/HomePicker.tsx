import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Icon } from "@/components/ui/Icon";
import { ICON } from "@/components/ui/icons";
import { useProjectsWords } from "@/components/admin/content/projectsWords";
import styles from "@/components/admin/content/EditorPhone.module.css";
import type { Project } from "@/content/schema";

/*
 * Which projects the home page shows: one button with the count, and a menu
 * with a checkbox per project. Any number can be picked. The menu stays open,
 * so several change in one visit; like every field of the form, the choice is
 * live once it is published.
 */
export interface HomePickerProps {
  items: readonly Project[];
  onChange: (index: number, on: boolean) => void;
  /** The house alone, for a phone's list head; the count is then its name. */
  iconOnly?: boolean;
}

export function HomePicker({ items, onChange, iconOnly = false }: HomePickerProps) {
  const w = useProjectsWords();
  if (items.length === 0) return null;
  const label = w.homePick(items.filter((p) => p.home).length, items.length);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={`a-btn a-btn-ghost ${iconOnly ? styles.iconBtn : "min-h-11 rounded-[var(--a-r-ctl)] md:min-h-8"}`}
          aria-label={iconOnly ? label : undefined}
        >
          <Icon icon={ICON.home} aria-hidden="true" />
          {!iconOnly && label}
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
