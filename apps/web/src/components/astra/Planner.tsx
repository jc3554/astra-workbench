import { useGT } from "gt-react";
import { useEffectEvent, useEffect, useRef, useState } from "react";
import {
  Activity,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Bell,
  BookOpen,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Circle,
  CircleCheck,
  Clipboard,
  Download,
  FolderGit2,
  HeartPulse,
  Layers,
  ListTodo,
  Play,
  Plus,
  RefreshCw,
  CalendarPlus,
  Bot,
  Upload,
  UserRound,
  X,
} from "lucide-react";
import { Assistant, dayBrief, priority, type Advice } from "./Assistant";
import { Button } from "../ui/button";
import { WorkspacePageContainer } from "../WorkspacePageContainer";
import { cn, randomUUID } from "../../lib/utils";
import {
  request,
  dateKey,
  shiftDay,
  available,
  type Snapshot,
  type Plan,
  type Session,
  type Task,
  type Feed,
} from "./localBridge";

const brand = "Astra";
const notionProvider = "Notion";
const field =
  "rounded-lg border bg-background px-3 py-2 text-sm min-w-0 focus:ring-inset focus:ring-2 focus:ring-primary/40";
const muted = "text-xs text-muted-foreground";
const outline = "rounded-2xl border bg-card/40 px-4 py-4";
const blank = (
  date: string,
  section: string,
  kind: Task["kind"],
  text = "",
  source = "local",
): Task => ({ id: randomUUID(), date, section, kind, text, source, done: false, time: "" });
type Overlay =
  | { type: "edit"; task: Task }
  | { type: "send"; row: Session; text: string }
  | { type: "section"; id: string; name: string }
  | { type: "sessions"; focus?: string }
  | { type: "connections" }
  | { type: "assistant"; text: string; date: string }
  | { type: "import"; plan: Plan };
const sourceOf = (s: Session) => "project-" + s.key;
function Status({ row }: { row: Session }) {
  const gt = useGT();
  return (
    <span className={cn("inline-flex items-center gap-1.5", muted)}>
      <i
        className={cn(
          "size-1.5 rounded-full",
          row.pending || row.status === "failed"
            ? "bg-warning"
            : row.status === "running"
              ? "bg-success"
              : "bg-muted-foreground/60",
        )}
      />
      {row.pending ? gt`Needs input` : (row.status ?? gt`Idle`)} · {row.model}
    </span>
  );
}
function Sheet({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const gt = useGT();
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Open and close the native modal with this sheet.
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      aria-label={title}
      className="fixed inset-0 m-auto max-h-[85dvh] w-[min(94vw,570px)] overflow-y-auto rounded-2xl border bg-popover p-5 text-sm text-popover-foreground shadow-xl backdrop:bg-black/50"
    >
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-lg font-semibold">{title}</h2>
        <Button size="icon-sm" variant="ghost" aria-label={gt`Close`} onClick={close}>
          <X />
        </Button>
      </div>
      {children}
    </dialog>
  );
}
export function Planner({ desktop }: { desktop: boolean }) {
  const gt = useGT();
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [feed, setFeed] = useState<Feed>();
  const [now, setNow] = useState(() => new Date());
  const [all, setAll] = useState(false);
  const [chosen, setChosen] = useState<string>();
  const [overlay, setOverlay] = useState<Overlay>();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [advice, setAdvice] = useState<{ date: string; result: Advice }>();
  const [sent, setSent] = useState<string[]>([]);
  const [hidden, setHidden] = useState<string[]>(() =>
    JSON.parse(localStorage.getItem("astra.hidden") ?? "[]"),
  );
  const upload = useRef<HTMLInputElement>(null);
  const seq = useRef(0);
  const date = chosen ?? dateKey(now);
  const plan = snapshot?.plan;
  function report(e: unknown) {
    setError(e instanceof Error ? e.message : gt`Could not reach Astra.`);
  }
  async function refresh() {
    const serial = ++seq.current;
    try {
      const state = await request<Snapshot>("/state");
      if (serial === seq.current) {
        setSnapshot(state);
        setOffline(false);
      }
    } catch {
      if (serial === seq.current) setOffline(true);
    }
  }
  async function connections(force = false) {
    try {
      setFeed(await request<Feed>("/connections", { force }));
    } catch (e) {
      if (force) report(e);
    }
  }
  const pollState = useEffectEvent(refresh);
  const pollFeed = useEffectEvent(connections);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Subscribe to the local snapshot clock and release both poll timers on unmount.
  useEffect(() => {
    const first = setTimeout(() => {
      void pollState();
      void pollFeed();
    }, 0);
    const poll = setInterval(() => {
      setNow(new Date());
      if (!document.hidden) void pollState();
    }, 15000);
    const sync = setInterval(() => {
      if (!document.hidden) void pollFeed();
    }, 300000);
    return () => {
      clearTimeout(first);
      clearInterval(poll);
      clearInterval(sync);
    };
  }, []);
  async function action(run: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await run();
    } catch (e) {
      report(e);
    }
    setBusy(false);
  }
  function save(next: Plan, afterSave?: () => void, keepSheet = false) {
    void action(async () => {
      const result = await request<Pick<Snapshot, "revision" | "plan">>("/plan", {
        plan: next,
        revision: snapshot?.revision,
      });
      afterSave?.();
      seq.current++;
      setSnapshot((v) => v && { ...v, ...result });
      if (!keepSheet) setOverlay(undefined);
    });
  }
  if (!snapshot || !plan)
    return (
      <div className="m-auto space-y-3 p-6 text-center">
        <Layers className="mx-auto" />
        <h2 className="font-medium">
          {offline ? gt`Waiting for the Astra service` : gt`Opening your day…`}
        </h2>
        {offline && (
          <>
            <p className={muted}>{gt`Retrying automatically. You can keep using your chats.`}</p>
            <Button
              variant="outline"
              onClick={() => {
                void refresh();
                void connections();
              }}
            >
              {gt`Reconnect`}{" "}
            </Button>
          </>
        )}
      </div>
    );
  const { rows } = snapshot;
  const sections = plan.sections;
  const goals = plan.blocks.filter((b) => b.date === date && b.kind === "goal");
  const pins = plan.blocks
    .filter((b) => b.date === date && b.kind === "reminder")
    .sort((a, b) => a.time.localeCompare(b.time));
  const due = plan.blocks.filter(
    (b) =>
      b.kind === "reminder" &&
      !b.done &&
      b.time &&
      b.date === dateKey(now) &&
      b.time <= now.toTimeString().slice(0, 5),
  );
  const complete = goals.filter((b) => b.done).length;
  const percent = goals.length ? Math.round((complete * 100) / goals.length) : 0;
  const work = sections.find((s) => s.id === "work")?.id ?? sections[0]!.id;
  const added = (source: string) => goals.some((b) => b.source === source);
  const ordered = [...rows].sort((a, b) => priority(a) - priority(b));
  const blocked = ordered.filter((r) => priority(r) < 3);
  const running = rows.filter((r) => ["running", "queued", "starting"].includes(r.status));
  const suggestions = ordered.filter(
    (r) => r.suggestion && !added(sourceOf(r)) && !hidden.includes(date + r.id + r.runId),
  );
  const notion = feed?.links.find((f) => f.name === notionProvider);
  const whoop = feed?.links.find((f) => f.name === "WHOOP");
  const close = () => {
    setOverlay(undefined);
    setError("");
  };
  function change(task: Task) {
    if (!plan) return;
    save({
      ...plan,
      blocks: plan.blocks.some((b) => b.id === task.id)
        ? plan.blocks.map((b) => (b.id === task.id ? task : b))
        : [...plan.blocks, task],
    });
  }
  function move(task: Task, other?: Task) {
    if (!other || !plan) return;
    const blocks = [...plan.blocks];
    blocks[blocks.indexOf(task)] = other;
    blocks[plan.blocks.indexOf(other)] = task;
    save({ ...plan, blocks });
  }
  function review(row: Session, text: string) {
    setOverlay({ type: "send", row, text });
  }
  function sendButton(row: Session, text: string) {
    const submitted = sent.includes(row.id + row.runId);
    return (
      <Button
        size="compact"
        variant="outline"
        disabled={!available(row) || submitted || busy}
        onClick={() => review(row, text)}
      >
        <Play />
        {submitted
          ? gt`Sent`
          : row.pending
            ? gt`Needs input`
            : available(row)
              ? gt`Run agent`
              : gt`Busy`}
      </Button>
    );
  }
  function open(row: Session, t3 = false) {
    void action(async () => {
      await request("/open", { id: row.id, runId: row.runId, t3 });
      setNotice(gt`Requested session in ${{ app: t3 ? "T3 Code" : (row.target?.app ?? "") }}`);
    });
  }
  function sessionButtons(row: Session) {
    const target = row.target;
    return (
      <div className="flex flex-wrap items-center gap-1">
        {target?.url && (
          <Button variant="outline" size="compact" onClick={() => open(row)}>
            {target.app}
            <ArrowUpRight />
          </Button>
        )}
        {target?.app === "ChatGPT" && available(row) && (
          <Button
            size="compact"
            variant="outline"
            disabled={busy}
            onClick={() =>
              void action(async () => {
                await request("/terminal", { id: row.id, runId: row.runId });
                setNotice(gt`Opened the Codex session in Terminal.`);
              })
            }
          >
            {gt`Resume Codex in Terminal`}
          </Button>
        )}
        {target && (
          <Button
            size="compact"
            variant="ghost-muted"
            title={target.resume}
            onClick={() =>
              void action(async () => {
                await navigator.clipboard.writeText(target.resume);
                setNotice(
                  gt`Copied ${{ app: target.app }} resume command. Use the same profile and working directory.`,
                );
              })
            }
          >
            <Clipboard />
            {gt`Copy ${{ app: target.app }} resume`}
          </Button>
        )}
        <Button size="compact" variant="ghost-muted" onClick={() => open(row, true)}>
          T3 <ArrowUpRight />
        </Button>
      </div>
    );
  }
  const message = (error || notice) && (
    <div
      role="status"
      className={cn(
        "flex items-center justify-between gap-2 rounded-lg bg-muted p-2 text-xs",
        error && "text-warning",
      )}
    >
      {error || notice}
      <Button
        size="icon-xs"
        variant="ghost"
        aria-label={gt`Dismiss`}
        onClick={() => {
          setError("");
          setNotice("");
        }}
      >
        <X />
      </Button>
    </div>
  );
  const edit = overlay?.type === "edit" ? overlay.task : undefined;
  const editing = edit && plan.blocks.some((t) => t.id === edit.id);
  const dateLabel = new Date(date + "T12:00:00").toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-background text-sm text-foreground">
      <WorkspacePageContainer width="readable" className="gap-5">
        <div className="flex flex-wrap items-center gap-2">
          {!desktop && (
            <span className="mr-auto flex items-center gap-2 font-semibold">
              <Layers className="size-5 text-primary" />
              {brand}{" "}
              <span className="font-normal text-muted-foreground">{gt`/ Daily planner`}</span>
            </span>
          )}
          <Button
            className="ml-auto"
            variant="ghost-muted"
            size="sm"
            onClick={() => setOverlay({ type: "sessions" })}
          >
            <FolderGit2 />
            {gt`Sessions · ${{ count: rows.length }}`}
          </Button>
          <Button
            variant="ghost-muted"
            size="sm"
            onClick={() => setOverlay({ type: "connections" })}
          >
            <Activity />
            {gt`Connections`}
          </Button>
        </div>
        {!overlay && message}
        {offline && (
          <p
            role="status"
            className="text-warning"
          >{gt`Astra is reconnecting. Showing the last saved plan.`}</p>
        )}
        {due.map((t) => (
          <button
            type="button"
            key={t.id}
            className="flex items-center gap-2 rounded-xl bg-warning/10 p-3 text-left wrap-anywhere"
            onClick={() => setOverlay({ type: "edit", task: t })}
          >
            <Bell className="size-4" />
            {t.time} · {t.text}
          </button>
        ))}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">
              {date === dateKey(now) ? gt`Today` : gt`Daily plan`}
            </h1>
            <p className="mt-1 text-muted-foreground">{dateLabel}</p>
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={gt`Previous day`}
              onClick={() => setChosen(shiftDay(date, -1))}
            >
              <ChevronLeft />
            </Button>
            <input
              type="date"
              aria-label={gt`Planner date`}
              className="rounded-md border px-2 py-1 text-xs"
              value={date}
              onChange={(e) => setChosen(e.target.value || undefined)}
            />
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={gt`Next day`}
              onClick={() => setChosen(shiftDay(date, 1))}
            >
              <ChevronRight />
            </Button>
            <Button size="sm" variant="outline" onClick={() => setChosen(undefined)}>
              <CalendarDays />
              {gt`Today`}{" "}
            </Button>
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <section className="min-w-0 space-y-6">
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border bg-gradient-to-r from-primary/10 to-transparent p-4">
              <div
                style={{
                  background: "conic-gradient(var(--primary) " + percent + "%,var(--border) 0)",
                }}
                className="grid size-14 shrink-0 place-items-center rounded-full"
              >
                <span className="grid size-12 place-items-center rounded-full bg-background text-xs font-medium tabular-nums">
                  {percent}%
                </span>
              </div>
              <div>
                <h2 className="font-medium">{gt`Daily goals`}</h2>
                <div className={muted}>
                  {gt`${{ complete }} of ${{ count: goals.length }} completed`}{" "}
                </div>
              </div>
              <div className="ml-auto flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setOverlay({ type: "edit", task: blank(date, sections[0]!.id, "goal") })
                  }
                >
                  <Plus />
                  {gt`Goal`}{" "}
                </Button>
                <Button
                  size="sm"
                  onClick={() =>
                    setOverlay({ type: "assistant", date, text: dayBrief(date, goals, ordered) })
                  }
                >
                  <Bot /> {gt`Plan with Astra`}
                </Button>
              </div>
              <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 border-t pt-3 text-xs text-muted-foreground">
                <button
                  type="button"
                  className="flex items-center gap-1.5 hover:text-foreground"
                  onClick={() => setOverlay({ type: "sessions" })}
                >
                  <Activity className="size-3.5" /> {gt`${{ count: running.length }} active`}
                </button>
                {blocked.length > 0 && (
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center gap-1.5 hover:text-foreground"
                    onClick={() => setOverlay({ type: "sessions", focus: blocked[0]!.id })}
                  >
                    <i className="size-1.5 shrink-0 rounded-full bg-warning" />
                    <span className="shrink-0">
                      {blocked.length === 1
                        ? gt`1 needs attention`
                        : gt`${{ count: blocked.length }} need attention`}
                    </span>
                    <span className="hidden truncate sm:inline">{blocked[0]!.title}</span>
                  </button>
                )}
                <button
                  type="button"
                  className="ml-auto flex items-center gap-1 hover:text-foreground"
                  onClick={() =>
                    document.getElementById("astra-suggestions")?.scrollIntoView({ block: "start" })
                  }
                >
                  {suggestions.length === 1
                    ? gt`1 suggestion`
                    : gt`${{ count: suggestions.length }} suggestions`}{" "}
                  <ArrowDown className="size-3" />
                </button>
              </div>
            </div>
            <section className={outline}>
              <div className="flex items-center gap-2 font-medium">
                <Bell className="size-4 text-warning" />
                {gt`Keep in mind`}{" "}
                <Button
                  size="icon-sm"
                  variant="ghost"
                  className="ml-auto"
                  aria-label={gt`Add reminder`}
                  onClick={() =>
                    setOverlay({ type: "edit", task: blank(date, sections[0]!.id, "reminder") })
                  }
                >
                  <Plus />
                </Button>
              </div>
              {!pins.length && <p className={muted}>{gt`Pin a note or set an in-app reminder.`}</p>}
              {pins.map((t) => (
                <div className="mt-2 flex flex-wrap items-center gap-2 border-t pt-2" key={t.id}>
                  <input
                    aria-label={gt`Acknowledge`}
                    type="checkbox"
                    checked={t.done}
                    onChange={() => change({ ...t, done: !t.done })}
                  />
                  <button
                    type="button"
                    className={cn(
                      "min-w-32 flex-1 text-left wrap-anywhere",
                      t.done && "line-through opacity-60",
                    )}
                    onClick={() => setOverlay({ type: "edit", task: t })}
                  >
                    {t.time || gt`All day`} · {t.text}
                  </button>
                  <Button
                    size="compact"
                    variant="outline"
                    disabled={busy}
                    title={gt`Open a Google Calendar draft with the reminder in its description.`}
                    onClick={() =>
                      void action(async () => {
                        await request("/calendar", { id: t.id, revision: snapshot.revision });
                        setNotice(
                          gt`Google Calendar draft opened. Check the account, privacy and free time, then click Save.`,
                        );
                      })
                    }
                  >
                    <CalendarPlus /> {gt`Add to Calendar`}
                  </Button>
                </div>
              ))}
            </section>
            {sections.map((section) => {
              const list = goals.filter((b) => b.section === section.id);
              const Icon =
                section.id === "work"
                  ? BriefcaseBusiness
                  : section.id === "school"
                    ? BookOpen
                    : section.id === "personal"
                      ? UserRound
                      : ListTodo;
              return (
                <section key={section.id}>
                  <button
                    type="button"
                    className="flex w-full cursor-pointer items-center gap-2 border-b pb-2 text-left font-medium wrap-anywhere hover:text-primary"
                    onClick={() => setOverlay({ type: "section", ...section })}
                  >
                    <Icon className="size-4 shrink-0 text-muted-foreground" />
                    {section.name}
                    <span className={cn(muted, "ml-auto")}>
                      {list.filter((t) => t.done).length}/{list.length}
                    </span>
                  </button>
                  {list.map((b, i) => {
                    const agent = rows.find((r) => sourceOf(r) === b.source);
                    return (
                      <div
                        key={b.id}
                        className="group flex flex-wrap items-center gap-2 border-b border-border/50 py-2"
                      >
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={b.done}
                          aria-label={b.text}
                          disabled={busy}
                          onClick={() => change({ ...b, done: !b.done })}
                        >
                          {b.done ? (
                            <CircleCheck className="size-4.5 text-primary" />
                          ) : (
                            <Circle className="size-4.5 text-muted-foreground" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setOverlay({ type: "edit", task: b })}
                          className={cn(
                            "min-w-24 flex-1 cursor-pointer text-left wrap-anywhere hover:text-primary",
                            b.done && "text-muted-foreground line-through",
                          )}
                        >
                          {b.text}
                          {agent && (
                            <span className={cn(muted, "block")}>
                              {agent.model} · {agent.title}
                            </span>
                          )}
                          {b.source.startsWith("notion-") && (
                            <small className="block text-muted-foreground">{notionProvider}</small>
                          )}
                        </button>
                        {list.length > 1 && (
                          <div className="flex opacity-60 group-hover:opacity-100">
                            <Button
                              size="icon-xs"
                              variant="ghost"
                              aria-label={gt`Move up`}
                              disabled={!i}
                              onClick={() => move(b, list[i - 1])}
                            >
                              <ArrowUp />
                            </Button>
                            <Button
                              size="icon-xs"
                              variant="ghost"
                              aria-label={gt`Move down`}
                              disabled={i === list.length - 1}
                              onClick={() => move(b, list[i + 1])}
                            >
                              <ArrowDown />
                            </Button>
                          </div>
                        )}
                        {agent && (
                          <Button
                            variant="ghost-muted"
                            size="compact"
                            onClick={() => setOverlay({ type: "sessions", focus: agent.id })}
                          >
                            {gt`Session`}{" "}
                          </Button>
                        )}
                        {agent && !b.done && sendButton(agent, b.text)}
                      </div>
                    );
                  })}
                  <form
                    key={date}
                    className="flex items-center gap-2 py-2 text-muted-foreground focus-within:text-foreground"
                    onSubmit={(e) => {
                      e.preventDefault();
                      const input = e.currentTarget.elements.namedItem("task") as HTMLInputElement;
                      if (input.value.trim() && !busy) {
                        const draft = input.value;
                        save(
                          {
                            ...plan,
                            blocks: [...plan.blocks, blank(date, section.id, "goal", draft.trim())],
                          },
                          () => {
                            if (input.value === draft) input.value = "";
                          },
                        );
                      }
                    }}
                  >
                    <Button type="submit" variant="ghost" size="icon-xs" aria-label={gt`Add goal`}>
                      <Plus />
                    </Button>
                    <input
                      aria-label={gt`Add to ${{ section: section.name }}`}
                      className="min-w-0 flex-1 py-1 outline-none"
                      name="task"
                      placeholder={gt`Add a goal…`}
                      maxLength={500}
                      autoComplete="off"
                    />
                  </form>
                </section>
              );
            })}
            <Button
              variant="ghost-muted"
              size="sm"
              onClick={() => setOverlay({ type: "section", id: randomUUID(), name: "" })}
            >
              <Plus />
              {gt`New section`}{" "}
            </Button>
          </section>
          <div className="min-w-0 space-y-4">
            <section id="astra-suggestions" className={outline}>
              <div className="flex items-center gap-2 font-medium">
                <Bot className="size-4 text-primary" />
                {gt`From your projects`}
                <span className={cn(muted, "ml-auto")}>{suggestions.length}</span>
              </div>
              <p
                className={cn(muted, "mt-1")}
              >{gt`Based on open plans, recent runs and Git changes`}</p>
              {suggestions.length === 0 && (
                <p className="mt-3 text-muted-foreground">{gt`No more suggestions for this day.`}</p>
              )}
              {suggestions.slice(0, all ? undefined : 3).map((r) => (
                <div key={r.id} className="mt-4 space-y-2 border-t pt-3">
                  <div className="flex items-center gap-1">
                    <span className={cn(muted, "mr-auto truncate")}>
                      {r.suggestion!.why} · {r.model}
                    </span>
                    <Button
                      variant="ghost-muted"
                      size="icon-xs"
                      aria-label={gt`Hide suggestion`}
                      onClick={() => {
                        const next = [...hidden, date + r.id + r.runId].slice(-300);
                        setHidden(next);
                        localStorage.setItem("astra.hidden", JSON.stringify(next));
                      }}
                    >
                      <X />
                    </Button>
                  </div>
                  {r.suggestion!.why === "Pending plan step" && (
                    <p className="truncate font-medium">{r.title}</p>
                  )}
                  <p className="wrap-anywhere">{r.suggestion!.text}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="compact"
                      variant="secondary"
                      disabled={busy}
                      onClick={() =>
                        change(blank(date, work, "goal", r.suggestion!.text, sourceOf(r)))
                      }
                    >
                      <Plus />
                      {gt`Add to day`}{" "}
                    </Button>
                    {sendButton(r, r.suggestion!.text)}
                    <Button
                      size="compact"
                      variant="ghost-muted"
                      onClick={() => setOverlay({ type: "sessions", focus: r.id })}
                    >
                      {gt`Session`}{" "}
                    </Button>
                  </div>
                </div>
              ))}
              {suggestions.length > 3 && (
                <Button
                  className="mt-2"
                  size="compact"
                  variant="ghost-muted"
                  onClick={() => setAll(!all)}
                >
                  {all ? gt`Show less` : gt`Show all ${{ count: suggestions.length }}`}
                </Button>
              )}
              {hidden.some((k) => k.startsWith(date)) && (
                <Button
                  size="compact"
                  variant="ghost"
                  onClick={() => {
                    const next = hidden.filter((k) => !k.startsWith(date));
                    setHidden(next);
                    localStorage.setItem("astra.hidden", JSON.stringify(next));
                  }}
                >
                  {gt`Restore suggestions`}{" "}
                </Button>
              )}
            </section>
            {notion?.tasks && (
              <section className={outline}>
                <h2 className="font-medium">{gt`Notion inbox`}</h2>
                {notion.tasks
                  .filter((t) => !added("notion-" + t.id))
                  .map((t) => (
                    <div key={t.id} className="flex items-center gap-2 border-b py-2">
                      <span className="flex-1 wrap-anywhere">
                        {t.text}
                        <small className="block">{t.date}</small>
                      </span>
                      <Button
                        size="compact"
                        variant="outline"
                        onClick={() => change(blank(date, work, "goal", t.text, "notion-" + t.id))}
                      >
                        {gt`Add to day`}{" "}
                      </Button>
                    </div>
                  ))}
                {notion.hasMore && <p className={muted}>{gt`Latest 100 pages only`}</p>}
              </section>
            )}
            {whoop?.status === "Connected" && (
              <section className={outline}>
                <h2 className="flex items-center gap-2 font-medium">
                  <HeartPulse className="size-4" />
                  {gt`WHOOP · Latest`}{" "}
                </h2>
                {[gt`Recovery`, gt`Sleep performance`].map((label, i) => {
                  const score = i ? whoop.sleep : whoop.recovery;
                  const time = i ? whoop.sleptAt : whoop.recoveredAt;
                  return (
                    <div key={label} className="mt-3">
                      <div className="flex justify-between">
                        <span>{label}</span>
                        <strong>{score == null ? "–" : score + "%"}</strong>
                      </div>
                      <progress className="w-full accent-primary" max={100} value={score ?? 0} />
                      {time && <p className={muted}>{new Date(time).toLocaleString()}</p>}
                    </div>
                  );
                })}
              </section>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t pt-3">
          <span className={cn(muted, "mr-auto")}>
            {gt`On this Mac ·`} {new Date(snapshot.time).toLocaleTimeString()}
          </span>
          <Button
            variant="ghost-muted"
            size="sm"
            onClick={() => {
              const a = document.createElement("a");
              a.download = "astra-" + date + ".json";
              a.href = URL.createObjectURL(
                new Blob([JSON.stringify(plan)], { type: "application/json" }),
              );
              a.click();
              setTimeout(() => URL.revokeObjectURL(a.href), 2000);
            }}
          >
            <Download />
            {gt`Export`}
          </Button>
          <Button variant="ghost-muted" size="sm" onClick={() => upload.current?.click()}>
            <Upload />
            {gt`Import`}
          </Button>
          <input
            type="file"
            accept=".json"
            hidden
            ref={upload}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file)
                void action(async () => {
                  const p = JSON.parse(await file.text()) as Plan;
                  if (p.version !== 1 || !Array.isArray(p.blocks) || !Array.isArray(p.sections))
                    throw Error(gt`Invalid planner file`);
                  setOverlay({ type: "import", plan: p });
                });
            }}
          />
        </div>
      </WorkspacePageContainer>
      {overlay && (
        <Sheet
          title={
            overlay.type === "assistant"
              ? gt`Plan with Astra`
              : overlay.type === "sessions"
                ? gt`Project sessions`
                : overlay.type === "connections"
                  ? gt`Connections`
                  : overlay.type === "send"
                    ? gt`Review agent task`
                    : overlay.type === "import"
                      ? gt`Import planner`
                      : overlay.type === "section"
                        ? gt`Planner section`
                        : edit?.kind === "goal"
                          ? editing
                            ? gt`Edit goal`
                            : gt`New goal`
                          : editing
                            ? gt`Edit reminder`
                            : gt`New reminder`
          }
          close={close}
        >
          {message}
          {overlay.type === "assistant" && (
            <Assistant
              sections={sections}
              initialText={overlay.text}
              run={action}
              busy={busy}
              reply={advice?.date === overlay.date ? advice.result : undefined}
              setReply={(result) => setAdvice({ date: overlay.date, result })}
              added={(text) =>
                plan.blocks.some(
                  (b) => b.date === overlay.date && b.kind === "goal" && b.text === text,
                )
              }
              add={(text, section) =>
                save(
                  {
                    ...plan,
                    blocks: [...plan.blocks, blank(overlay.date, section, "goal", text, "astra")],
                  },
                  undefined,
                  true,
                )
              }
            />
          )}
          {overlay.type === "sessions" && (
            <div className="space-y-4">
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  void action(async () => {
                    await request("/dashboard");
                  })
                }
              >
                {gt`Mission control & project memory`} <ArrowUpRight />
              </Button>
              {ordered
                .filter((r) => !overlay.focus || overlay.focus === r.id)
                .map((r) => (
                  <div className="space-y-1.5 border-b pb-4 wrap-anywhere" key={r.id}>
                    <Status row={r} />
                    <h3 className="font-medium">{r.title}</h3>
                    <p className={muted}>
                      {r.project} ·{" "}
                      {r.git
                        ? r.git.branch +
                          " · " +
                          r.git.changed +
                          " changed · " +
                          r.git.conflicts +
                          " conflicts"
                        : gt`Git unavailable`}
                    </p>
                    {r.note && (
                      <p className="whitespace-pre-wrap text-xs text-muted-foreground">{r.note}</p>
                    )}
                    {sessionButtons(r)}
                    {r.target && !r.target.url && (
                      <p className={muted}>
                        {gt`No verified desktop mapping. Resume requires a matching ${{ app: r.target.app }} profile.`}{" "}
                      </p>
                    )}
                  </div>
                ))}
            </div>
          )}
          {overlay.type === "connections" && (
            <div className="space-y-5">
              <p className={muted}>
                {gt`Read-only on this Mac. No account data is sent to an agent automatically.`}{" "}
              </p>
              {feed?.links.map((link) => (
                <div key={link.name} className="space-y-2 border-t pt-3">
                  <h3 className="flex items-center justify-between font-medium">
                    {link.name}
                    <span className={muted}>{link.status}</span>
                  </h3>
                  <p>
                    {link.name === notionProvider
                      ? gt`Import unfinished tasks from one data source.`
                      : gt`View the latest recovery and sleep performance scores.`}
                  </p>
                  {link.status !== "Connected" && (
                    <p className={muted}>
                      {link.name === notionProvider
                        ? gt`Set NOTION_TOKEN and NOTION_DATA_SOURCE_ID in the launcher environment, then restart.`
                        : gt`Set WHOOP_ACCESS_TOKEN with read:recovery and read:sleep in the launcher environment, then restart.`}{" "}
                    </p>
                  )}
                </div>
              ))}
              <Button variant="outline" size="sm" onClick={() => void connections(true)}>
                <RefreshCw />
                {gt`Refresh connections`}{" "}
              </Button>
            </div>
          )}
          {overlay.type === "send" && (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void action(async () => {
                  await request("/send", {
                    confirmed: true,
                    permissions: overlay.row.permissions,
                    model: overlay.row.model,
                    id: overlay.row.id,
                    runId: overlay.row.runId,
                    text: overlay.text,
                  });
                  setSent((list) => [...list, overlay.row.id + overlay.row.runId]);
                  setOverlay(undefined);
                  setNotice(
                    gt`Task sent to ${{ model: overlay.row.model }}. Check Sessions for progress.`,
                  );
                  void refresh();
                });
              }}
            >
              <h3 className="wrap-anywhere font-medium">{overlay.row.title}</h3>
              <Status row={overlay.row} />
              <p className="rounded-xl bg-muted p-3 text-xs wrap-anywhere">
                {gt`This starts a turn in the existing session with ${{ mode: overlay.row.permissions }} permissions. The agent may modify files or use connected tools. Only the message below is sent.`}{" "}
              </p>
              <textarea
                aria-label={gt`Message to agent`}
                required
                maxLength={500}
                className={cn(field, "min-h-32 w-full")}
                value={overlay.text}
                onChange={(e) => setOverlay({ ...overlay, text: e.target.value })}
              />
              <Button type="submit" disabled={busy || !overlay.text.trim()}>
                <Play />
                {busy ? gt`Sending…` : gt`Send to agent`}
              </Button>
            </form>
          )}
          {edit && (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (edit.text.trim()) change({ ...edit, text: edit.text.trim() });
              }}
            >
              <textarea
                required
                aria-label={gt`Task text`}
                maxLength={500}
                value={edit.text}
                className={cn(field, "w-full")}
                onChange={(e) =>
                  setOverlay({ type: "edit", task: { ...edit, text: e.target.value } })
                }
              />
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label={gt`Section`}
                  value={edit.section}
                  className={field}
                  onChange={(e) =>
                    setOverlay({ type: "edit", task: { ...edit, section: e.target.value } })
                  }
                >
                  {sections.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <input
                  aria-label={gt`Date`}
                  type="date"
                  required
                  className={field}
                  value={edit.date}
                  onChange={(e) =>
                    setOverlay({ type: "edit", task: { ...edit, date: e.target.value } })
                  }
                />
                {edit.kind === "reminder" && (
                  <input
                    aria-label={gt`Time`}
                    type="time"
                    value={edit.time}
                    className={field}
                    onChange={(e) =>
                      setOverlay({
                        type: "edit",
                        task: { ...edit, time: e.target.value, done: false },
                      })
                    }
                  />
                )}
              </div>
              {edit.kind === "reminder" && (
                <p className={muted}>
                  {gt`Leave time blank to pin all day. Timed reminders appear while the planner is open.`}{" "}
                </p>
              )}
              <div className="flex gap-2">
                <Button type="submit" disabled={busy}>
                  <Check />
                  {gt`Save`}{" "}
                </Button>
                {editing && (
                  <Button
                    variant="ghost-destructive"
                    onClick={() =>
                      save({ ...plan, blocks: plan.blocks.filter((t) => t.id !== edit.id) })
                    }
                  >
                    {gt`Delete`}{" "}
                  </Button>
                )}
              </div>
            </form>
          )}
          {overlay.type === "section" && (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                const name = overlay.name.trim();
                if (
                  !name ||
                  sections.some(
                    (s) => s.name.toLowerCase() === name.toLowerCase() && s.id !== overlay.id,
                  )
                )
                  return setError(gt`Use a unique section name.`);
                save({
                  ...plan,
                  sections: sections.some((s) => s.id === overlay.id)
                    ? sections.map((s) => (s.id === overlay.id ? { ...s, name } : s))
                    : [...sections, { name, id: overlay.id }],
                });
              }}
            >
              <input
                aria-label={gt`Section name`}
                className={cn(field, "w-full")}
                maxLength={100}
                required
                value={overlay.name}
                onChange={(e) => setOverlay({ ...overlay, name: e.target.value })}
              />
              <Button type="submit" disabled={busy}>
                {gt`Save`}{" "}
              </Button>
              {sections.some((s) => s.id === overlay.id) && (
                <Button
                  variant="ghost-destructive"
                  disabled={
                    sections.length === 1 || plan.blocks.some((b) => b.section === overlay.id)
                  }
                  onClick={() =>
                    save({ ...plan, sections: sections.filter((s) => s.id !== overlay.id) })
                  }
                >
                  {gt`Delete empty section`}{" "}
                </Button>
              )}
            </form>
          )}
          {overlay.type === "import" && (
            <div className="space-y-4">
              <p>
                {gt`Merge ${{ count: overlay.plan.blocks.length }} entries? Existing IDs are kept. Imported goals won’t run automatically.`}{" "}
              </p>
              <Button
                disabled={busy}
                onClick={() =>
                  save({
                    ...plan,
                    sections: [
                      ...sections,
                      ...overlay.plan.sections.filter(
                        (s) => !sections.some((current) => current.id === s.id),
                      ),
                    ],
                    blocks: [
                      ...plan.blocks,
                      ...overlay.plan.blocks.filter(
                        (b) => !plan.blocks.some((current) => current.id === b.id),
                      ),
                    ],
                  })
                }
              >
                {gt`Merge planner`}{" "}
              </Button>
            </div>
          )}
        </Sheet>
      )}
    </div>
  );
}
