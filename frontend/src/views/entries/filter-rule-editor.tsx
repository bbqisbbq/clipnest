import { CircleCheckBig, Folder, FileText, Image as ImageIcon, Link2, Pin, Star, StickyNote, Code2, Sparkles, Type } from "lucide-react";
import type { FilterCondition, FilterFieldSpec, FilterGroup } from "../../lib/api";
import { cn } from "../../lib/utils";
import { Input, Select } from "../../ui/field";

// 规则编辑器：组 + 条件行，最多一层嵌套。
//
// 字段与算子都从后端 GetFilterFields() 来（唯一白名单），这里只负责把它们画成下拉框
// —— UI 不许自己发明字段，否则编译期会把它们悄悄丢掉。

const OP_LABEL: Record<string, string> = {
  is: "是",
  isNot: "不是",
  anyOf: "是其中任一",
  has: "有",
  hasNot: "没有",
  contains: "包含",
  notContains: "不包含",
  newerThan: "晚于（天）",
  olderThan: "早于（天）",
};

/** 有固定取值的字段给下拉框，其余给输入框 */
const VALUE_OPTIONS: Record<string, { value: string; label: string }[]> = {
  todo: [
    { value: "open", label: "有未完成" },
    { value: "done", label: "全部完成" },
    { value: "none", label: "没有待办" },
  ],
  pinned: [
    { value: "true", label: "是" },
    { value: "false", label: "否" },
  ],
  archived: [
    { value: "true", label: "是" },
    { value: "false", label: "否" },
  ],
  source: [
    { value: "manual", label: "手写" },
    { value: "clipboard", label: "剪贴板采集" },
    { value: "import", label: "导入" },
  ],
  kind: [
    { value: "text", label: "文本" },
    { value: "link", label: "链接" },
    { value: "image", label: "图片" },
    { value: "files", label: "文件引用" },
    { value: "rich", label: "富文本" },
    { value: "custom", label: "自定义格式" },
  ],
  action: [
    { value: "clipboard", label: "在粘贴列表里" },
    { value: "snippet", label: "是片段" },
  ],
};

const PLACEHOLDER: Record<string, string> = {
  tag: "标签名，多个用逗号分隔",
  text: "关键词",
  ageDays: "天数，例如 30",
  day: "2026-11-19",
};

export const GROUP_OP_LABEL: Record<string, string> = {
  and: "满足全部",
  or: "满足任一",
  not: "都不是",
};

function emptyCondition(fields: FilterFieldSpec[]): FilterCondition {
  const first = fields[0]?.field ?? "tag";
  // 值必须与下拉里显示的那一项一致：以前新建条件是 value=""，下拉却显示第一项，
  // 于是"命中 N 条"按空值算，存下去的规则和眼前看到的不是一回事。
  const fallback = VALUE_OPTIONS[first]?.[0]?.value ?? "";
  return { field: first, op: fields[0]?.ops?.[0] ?? "is", value: fallback };
}

export default function FilterRuleEditor({
  group,
  fields,
  onChange,
  disabled,
  depth = 0,
}: {
  group: FilterGroup;
  fields: FilterFieldSpec[];
  onChange: (next: FilterGroup) => void;
  /** 内置筛选器：规则不可改（query 是代码里的扁平字段） */
  disabled?: boolean;
  /** 子组只允许一层：depth=1 时不再给"添加组" */
  depth?: number;
}) {
  const conditions = group.conditions ?? [];
  const groups = group.groups ?? [];

  const setConditions = (next: FilterCondition[]) => onChange({ ...group, conditions: next });
  const setGroups = (next: FilterGroup[]) => onChange({ ...group, groups: next });

  const patchCondition = (i: number, patch: Partial<FilterCondition>) =>
    setConditions(conditions.map((c, idx) => (idx === i ? { ...c, ...patch } : c)));

  const changeField = (i: number, field: string) => {
    const spec = fields.find((f) => f.field === field);
    // 换字段时算子与取值一起重置，避免出现「文字 是 true」这种组合
    patchCondition(i, { field, op: spec?.ops?.[0] ?? "is", value: VALUE_OPTIONS[field]?.[0]?.value ?? "" });
  };

  return (
    <div className={cn("flex flex-col gap-1.5", disabled && "opacity-70")}>
      <div className="flex items-center gap-2">
        <Select
          value={group.op || "and"}
          onChange={(e) => onChange({ ...group, op: e.target.value })}
          disabled={disabled}
          className="w-[104px]"
        >
          {Object.entries(GROUP_OP_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        <span className="text-[11.5px] text-ink-3">
          {group.op === "not" ? "以下条件全部不成立" : "以下条件之间"}
        </span>
      </div>

      {conditions.map((c, i) => {
        const spec = fields.find((f) => f.field === c.field);
        const ops = spec?.ops ?? ["is"];
        const options = VALUE_OPTIONS[c.field];
        return (
          <div key={`c${i}`} className="flex items-center gap-1.5">
            <Select value={c.field} onChange={(e) => changeField(i, e.target.value)} disabled={disabled} className="flex-1">
              {fields.map((f) => (
                <option key={f.field} value={f.field}>
                  {f.label}
                </option>
              ))}
            </Select>
            <Select
              value={c.op}
              onChange={(e) => patchCondition(i, { op: e.target.value })}
              disabled={disabled}
              className="w-[96px]"
            >
              {ops.map((op) => (
                <option key={op} value={op}>
                  {OP_LABEL[op] ?? op}
                </option>
              ))}
            </Select>
            {options ? (
              <Select
                value={c.value || options[0].value}
                onChange={(e) => patchCondition(i, { value: e.target.value })}
                disabled={disabled}
                className="flex-1"
              >
                {options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            ) : (
              <Input
                value={c.value}
                placeholder={PLACEHOLDER[c.field] ?? ""}
                onChange={(e) => patchCondition(i, { value: e.target.value })}
                disabled={disabled}
                className="flex-1"
              />
            )}
            {!disabled ? (
              <button
                type="button"
                title="删除这个条件"
                onClick={() => setConditions(conditions.filter((_, idx) => idx !== i))}
                className="grid size-6 shrink-0 place-items-center rounded-xs text-ink-3 transition-colors hover:bg-danger/12 hover:text-danger"
              >
                ×
              </button>
            ) : null}
          </div>
        );
      })}

      {groups.map((sub, i) => (
        <div key={`g${i}`} className="rounded-sm border border-line-soft bg-void/30 p-2">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11px] text-ink-3">子组 {i + 1}</span>
            {!disabled ? (
              <button
                type="button"
                title="删除这个子组"
                onClick={() => setGroups(groups.filter((_, idx) => idx !== i))}
                className="grid size-5 place-items-center rounded-xs text-ink-3 transition-colors hover:bg-danger/12 hover:text-danger"
              >
                ×
              </button>
            ) : null}
          </div>
          <FilterRuleEditor
            group={sub}
            fields={fields}
            disabled={disabled}
            depth={depth + 1}
            onChange={(next) => setGroups(groups.map((g, idx) => (idx === i ? next : g)))}
          />
        </div>
      ))}

      {!disabled ? (
        <div className="flex items-center gap-3 pt-0.5">
          <button
            type="button"
            onClick={() => setConditions([...conditions, emptyCondition(fields)])}
            className="text-[12px] text-accent transition-colors hover:underline"
          >
            + 添加条件
          </button>
          {depth === 0 ? (
            <button
              type="button"
              onClick={() => setGroups([...groups, { op: "or", conditions: [emptyCondition(fields)] }])}
              title="子组用来表达「(A 且 B) 或 (C 且 D)」这种组合"
              className="text-[12px] text-accent transition-colors hover:underline"
            >
              + 添加子组
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** 筛选器图标名 → lucide 节点（名字是历史数据，别改） */
export const FILTER_ICONS: { name: string; icon: React.ReactNode }[] = [
  { name: "all", icon: <StickyNote className="size-3.5" /> },
  { name: "memo", icon: <Code2 className="size-3.5" /> },
  { name: "pin", icon: <Pin className="size-3.5" /> },
  { name: "snippet", icon: <Sparkles className="size-3.5" /> },
  { name: "todo", icon: <CircleCheckBig className="size-3.5" /> },
  { name: "star", icon: <Star className="size-3.5" /> },
  { name: "folder", icon: <Folder className="size-3.5" /> },
  { name: "files", icon: <FileText className="size-3.5" /> },
  { name: "image", icon: <ImageIcon className="size-3.5" /> },
  { name: "text", icon: <Type className="size-3.5" /> },
  { name: "link", icon: <Link2 className="size-3.5" /> },
];
