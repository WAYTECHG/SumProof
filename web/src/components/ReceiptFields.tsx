"use client";

import { Check as CheckIcon, Plus, Trash2, X } from "lucide-react";
import { useRef } from "react";
import {
  amountsEqual,
  describe,
  formatAmount,
  SUMMARY_FIELDS,
  type Check,
  type Item,
  type Receipt,
  type SummaryField,
} from "@/lib/consistency";

export const FIELD_LABEL: Record<SummaryField, string> = {
  subtotal: "Subtotal",
  discount: "Discount",
  service: "Service charge",
  tax: "Tax",
  total: "Total",
  cash: "Cash paid",
  change: "Change",
  card: "Card charge",
};

const ITEM_COLS: { key: keyof Item; label: string; numeric: boolean }[] = [
  { key: "name", label: "Item", numeric: false },
  { key: "qty", label: "Qty", numeric: true },
  { key: "unit_price", label: "Unit price", numeric: true },
  { key: "amount", label: "Amount", numeric: true },
];

export function cloneReceipt(receipt: Receipt | null | undefined): Receipt {
  if (!receipt) {
    return { items: [] };
  }
  const copy: Receipt = {
    items: (receipt.items ?? []).map((item) => ({ ...item })),
  };
  for (const field of SUMMARY_FIELDS) {
    if (receipt[field] !== undefined) {
      copy[field] = receipt[field];
    }
  }
  return copy;
}

export function receiptsEqual(a: Receipt | null | undefined, b: Receipt | null | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  for (const field of SUMMARY_FIELDS) {
    if ((a[field] ?? "") !== (b[field] ?? "")) {
      return false;
    }
  }
  const aItems = a.items ?? [];
  const bItems = b.items ?? [];
  if (aItems.length !== bItems.length) {
    return false;
  }
  for (let i = 0; i < aItems.length; i++) {
    const ai = aItems[i];
    const bi = bItems[i];
    if (
      (ai.name ?? "") !== (bi.name ?? "") ||
      (ai.qty ?? "") !== (bi.qty ?? "") ||
      (ai.unit_price ?? "") !== (bi.unit_price ?? "") ||
      (ai.amount ?? "") !== (bi.amount ?? "")
    ) {
      return false;
    }
  }
  return true;
}

export function ReceiptFields({
  value,
  update,
}: {
  value: Receipt;
  update: (fn: (r: Receipt) => void) => void;
}) {
  const items = value.items ?? [];
  const nextKeyRef = useRef(1);
  const rowKeysRef = useRef<number[]>([]);

  while (rowKeysRef.current.length < items.length) {
    rowKeysRef.current.push(nextKeyRef.current++);
  }
  if (rowKeysRef.current.length > items.length) {
    rowKeysRef.current.length = items.length;
  }

  const handleItemChange = (index: number, key: keyof Item, nextValue: string) => {
    update((draft) => {
      if (!draft.items) {
        draft.items = [];
      }
      draft.items[index] = {
        ...draft.items[index],
        [key]: nextValue,
      };
    });
  };

  const handleRemoveItem = (index: number) => {
    rowKeysRef.current.splice(index, 1);
    update((draft) => {
      draft.items?.splice(index, 1);
    });
  };

  const handleAddItem = () => {
    rowKeysRef.current.push(nextKeyRef.current++);
    update((draft) => {
      if (!draft.items) {
        draft.items = [];
      }
      draft.items.push({
        name: "",
        qty: "",
        unit_price: "",
        amount: "",
      });
    });
  };

  const handleSummaryChange = (field: SummaryField, nextValue: string) => {
    update((draft) => {
      if (nextValue.trim()) {
        draft[field] = nextValue;
      } else {
        delete draft[field];
      }
    });
  };

  return (
    <div>
      <div className="relative overflow-x-auto rounded-lg border border-line bg-surface">
        <table className="w-full min-w-[460px] text-[14px]">
          <thead>
            <tr className="border-b border-line bg-sunken/50 text-left text-[12.5px] font-medium text-muted">
              {ITEM_COLS.map((col) => (
                <th
                  key={col.key}
                  className={`px-3 py-2 font-medium ${
                    col.key === "name" ? "w-[44%]" : ""
                  } ${col.numeric ? "text-right" : ""}`}
                >
                  {col.label}
                </th>
              ))}
              <th className="w-10 px-2 py-2">
                <span className="sr-only">Remove line</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, rowIndex) => (
              <tr key={rowKeysRef.current[rowIndex]} className="border-b border-line last:border-0">
                {ITEM_COLS.map((col) => {
                  const cellValue = item[col.key] ?? "";
                  return (
                    <td key={col.key} className="px-1.5 py-1.5">
                      <input
                        name={`item-${rowIndex}-${col.key}`}
                        autoComplete="off"
                        aria-label={`${col.label}, line ${rowIndex + 1}`}
                        value={cellValue}
                        onChange={(e) =>
                          handleItemChange(rowIndex, col.key, e.target.value)
                        }
                        className={`tabular h-9 w-full rounded-md border border-transparent bg-transparent px-2 text-[14px] text-ink transition-[border-color,background-color] duration-150 ease-[var(--ease-out)] hover:border-line focus:border-accent focus:bg-surface focus:outline-none ${
                          col.numeric ? "text-right" : ""
                        }`}
                      />
                    </td>
                  );
                })}
                <td className="px-1 py-1.5 text-center">
                  <button
                    type="button"
                    aria-label={`Remove line ${rowIndex + 1}`}
                    onClick={() => handleRemoveItem(rowIndex)}
                    className="tactile grid h-8 w-8 place-items-center rounded-md text-muted transition-[transform,background-color,color] duration-150 ease-[var(--ease-out)] hover:bg-warn-soft hover:text-warn"
                  >
                    <Trash2 size={15} className="shrink-0" aria-hidden="true" />
                  </button>
                </td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr>
                <td
                  colSpan={5}
                  className="px-3 py-4 text-center text-[13.5px] text-muted"
                >
                  No line items listed. Add a line below.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <button
        type="button"
        onClick={handleAddItem}
        className="tactile mt-2.5 inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[13.5px] font-medium text-accent transition-[transform,background-color,border-color] duration-150 ease-[var(--ease-out)] hover:bg-accent-soft"
      >
        <Plus size={15} className="shrink-0" aria-hidden="true" /> Add line item
      </button>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {SUMMARY_FIELDS.map((field) => {
          const fieldValue = value[field] ?? "";
          return (
            <label
              key={field}
              htmlFor={`field-${field}`}
              className="flex min-w-0 flex-col gap-1"
            >
              <span className="text-[12.5px] font-medium text-muted">
                {FIELD_LABEL[field]}
              </span>
              <input
                id={`field-${field}`}
                name={`summary-${field}`}
                autoComplete="off"
                value={fieldValue}
                onChange={(e) => handleSummaryChange(field, e.target.value)}
                placeholder="—"
                className="tabular h-9 w-full rounded-lg border border-line bg-surface px-2.5 text-[14px] text-ink placeholder:text-muted/65 transition-[border-color,background-color] duration-150 ease-[var(--ease-out)] focus:border-accent focus:outline-none"
              />
            </label>
          );
        })}
      </div>
    </div>
  );
}

export function CheckList({ checks }: { checks: Check[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {checks.map((item) => {
        const taxIncluded =
          item.name === "summary_total" &&
          item.passed &&
          !amountsEqual(item.expected, item.found);
        const expectedValue = taxIncluded ? item.found : item.expected;
        const label = taxIncluded
          ? "Subtotal − discount + service = total (tax included)"
          : describe(item);

        return (
          <li
            key={item.name}
            className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-2.5 transition-[background-color,border-color] duration-150 ease-[var(--ease-out)] ${
              item.passed
                ? "border-line bg-surface"
                : "border-warn-line bg-warn-soft"
            }`}
          >
            <span
              className={`grid h-5 w-5 shrink-0 place-items-center rounded-full transition-[background-color,color,transform] duration-150 ease-[var(--ease-out)] ${
                item.passed
                  ? "bg-good-soft text-good"
                  : "bg-warn text-white"
              }`}
              aria-hidden="true"
            >
              {item.passed ? (
                <CheckIcon size={13} strokeWidth={2.75} className="shrink-0" />
              ) : (
                <X size={13} strokeWidth={2.75} className="shrink-0" />
              )}
            </span>

            <span className="min-w-0 flex-1 text-[13.5px] font-medium text-ink">
              {label}
            </span>

            <span className="tabular text-[13px] text-muted">
              expected{" "}
              <span className="font-semibold text-ink">
                {formatAmount(expectedValue)}
              </span>{" "}
              · found{" "}
              <span
                className={`font-semibold transition-[color] duration-150 ease-[var(--ease-out)] ${
                  item.passed ? "text-ink" : "text-warn"
                }`}
              >
                {formatAmount(item.found)}
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
