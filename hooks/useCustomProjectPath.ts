import { useCallback, useRef, useState } from "react";
import { errorMessage } from "@/lib/errors";
import type { NewSessionTarget } from "@/lib/new-session-context";

// The sidebar's folder picker ("Custom path…", "Open another project…") and
// "Use default directory": a folder goes through /api/cwd/validate, which
// answers its project identity and adds it to the file allow-list. For the
// files tab the validated folder becomes the sidebar's cwd; for the bar above
// a fresh composer it goes to the bar's callback, which decides whether the
// composer moves there. Also the project identity the sidebar learned last
// (a validated folder, a pick that named its project), which projectForCwd()
// prefers for that cwd.

/** The routes that create a folder to open: today's ~/pi-cwd folder, the starter project. */
type CreatedDirectoryEndpoint = "/api/default-cwd" | "/api/starter-project";

/** Who opened the folder picker: the files' project menu, or the composer's bar. */
export type CustomPathPurpose = "files" | "new-session";

/** A folder whose project identity the sidebar was told (validated, or picked with its project). */
export interface ValidatedProject {
  cwd: string;
  root: string;
  key: string;
}

const LAST_CUSTOM_CWD_STORAGE_KEY = "pi-web:last-custom-cwd";

function loadLastCustomCwd(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(LAST_CUSTOM_CWD_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
}

function saveLastCustomCwd(cwd: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LAST_CUSTOM_CWD_STORAGE_KEY, cwd);
  } catch {
    // Persistence is best-effort.
  }
}

interface CustomProjectPathOptions {
  /** A folder validated for the files tab: the sidebar's cwd moves there. */
  onSelectCwd: (cwd: string) => void;
  /** Settles focus once the change is on the page (the sidebar's focusAfterCommit). */
  focusAfterCommit: (target: () => HTMLElement | null) => void;
  /** The OS folder dialog's prompt. */
  selectDirectoryLabel: string;
}

/** 系统「选择文件夹」对话框（服务端在本机弹出）的结果：选了、取消了、已经开着一个，
 *  或这里没有（远程访问、不支持的平台、出错）。 */
type NativeFolderChoice = { path: string } | "cancelled" | "busy" | "unavailable";

async function chooseFolderNatively(prompt: string): Promise<NativeFolderChoice> {
  try {
    const res = await fetch("/api/cwd/pick", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt }),
    });
    const data = await res.json().catch(() => ({})) as { path?: string; error?: string };
    if (res.ok) return data.path ? { path: data.path } : "cancelled";
    return data.error === "busy" ? "busy" : "unavailable";
  } catch {
    return "unavailable";
  }
}

export function useCustomProjectPath({ onSelectCwd, focusAfterCommit, selectDirectoryLabel }: CustomProjectPathOptions) {
  // Open for the files tab's project list, or for the composer's bar ("new-session").
  const [open, setOpen] = useState<false | CustomPathPurpose>(false);
  // The last folder the user validated (this browser), the picker's starting path.
  const [value, setValue] = useState(loadLastCustomCwd);
  const [error, setError] = useState<string | null>(null);
  const [validating, setValidating] = useState(false);
  const [validatedProject, setValidatedProject] = useState<ValidatedProject | null>(null);
  // The composer's "Open another project…": where the validated folder goes,
  // and the control focus returns to when the composer does not move.
  const folderPickRef = useRef<((target: NewSessionTarget) => void) | null>(null);
  const folderReturnFocusRef = useRef<HTMLElement | null>(null);

  // `purpose`: who asked, the folder picker's opener by default ("Use default directory" names its own).
  const commit = useCallback(async (candidate?: string, { remember = true, purpose = open }: { remember?: boolean; purpose?: false | CustomPathPurpose } = {}): Promise<boolean> => {
    const path = (candidate ?? value).trim();
    if (!path || validating) return false;

    setValidating(true);
    setError(null);
    try {
      const res = await fetch("/api/cwd/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cwd: path }),
      });
      const data = await res.json().catch(() => ({})) as {
        cwd?: string;
        projectRoot?: string;
        projectKey?: string;
        error?: string;
      };
      if (!res.ok || data.error || !data.cwd || !data.projectRoot || !data.projectKey) {
        setError(data.error ?? `HTTP ${res.status}`);
        return false;
      }
      if (remember) {
        saveLastCustomCwd(data.cwd);
        setValue(data.cwd);
      }
      setOpen(false);
      if (purpose === "new-session") {
        // The composer's bar asked: the shell decides whether its fresh
        // composer moves there, and the sidebar's cwd moves only with it.
        const pick = folderPickRef.current;
        const opener = folderReturnFocusRef.current;
        folderPickRef.current = null;
        folderReturnFocusRef.current = null;
        pick?.({ cwd: data.cwd, projectKey: data.projectKey, projectRoot: data.projectRoot });
        // Not moved (the folder in use): the bar's control takes focus back.
        focusAfterCommit(() => (opener?.isConnected ? opener : null));
        return true;
      }
      setValidatedProject({
        cwd: data.cwd,
        root: data.projectRoot,
        key: data.projectKey,
      });
      onSelectCwd(data.cwd);
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setValidating(false);
    }
  }, [open, value, validating, focusAfterCommit, onSelectCwd]);

  // 选文件夹的入口：本机先弹系统的选择器（Finder 那种，有收藏夹、搜索、新建文件夹），
  // 远程访问、不支持的平台、出错时再回到应用内的 DirectoryPicker。
  // 记住「这里没有系统对话框」，之后直接开应用内选择器，不必每次先碰一次 403。
  const nativeFolderUnavailableRef = useRef(false);
  const chooseFolder = useCallback(async (purpose: CustomPathPurpose) => {
    setError(null);
    if (!nativeFolderUnavailableRef.current) {
      const choice = await chooseFolderNatively(selectDirectoryLabel);
      // 已经有一个对话框开着：它会给出结果，这次点击什么也不做。
      if (choice === "busy") return;
      if (choice === "cancelled") {
        folderPickRef.current = null;
        folderReturnFocusRef.current = null;
        setOpen(false);
        setError(null);
        return;
      }
      if (choice !== "unavailable") {
        // 系统对话框只给路径：校验和选定仍走 commit；没过就交给应用内选择器显示原因。
        if (await commit(choice.path, { purpose })) return;
        setValue(choice.path);
        setOpen(purpose);
        return;
      }
      nativeFolderUnavailableRef.current = true;
    }
    setOpen(purpose);
  }, [commit, selectDirectoryLabel]);
  // The composer's bar asks through the sidebar's handle, which is made once.
  const chooseFolderRef = useRef(chooseFolder);
  chooseFolderRef.current = chooseFolder;

  /** The files' "Custom path…" / "Open another project…". */
  const openForFiles = useCallback(() => {
    void chooseFolderRef.current("files");
  }, []);

  /**
   * The composer bar's "Open another project…": the validated folder goes to
   * `onPicked`; focus goes back to `returnFocusTo` when the composer does not move.
   */
  const openForNewSession = useCallback((onPicked: (target: NewSessionTarget) => void, returnFocusTo: HTMLElement | null) => {
    folderPickRef.current = onPicked;
    folderReturnFocusRef.current = returnFocusTo;
    void chooseFolderRef.current("new-session");
  }, []);

  /**
   * A folder the server creates (today's ~/pi-cwd folder, the starter project),
   * validated as a picked one.
   */
  const openCreatedDirectory = useCallback(async (endpoint: CreatedDirectoryEndpoint, purpose: CustomPathPurpose) => {
    try {
      const res = await fetch(endpoint, { method: "POST" });
      const data = await res.json() as { cwd?: string; error?: string };
      // Select it like any other directory, so validation, project identity and
      // the file allow-list all go through /api/cwd/validate. It is not a path
      // the user typed, so the custom-path picker does not remember it.
      if (data.cwd) await commit(data.cwd, { remember: false, purpose });
    } catch {
      // ignore
    }
  }, [commit]);
  /** "Use default directory": today's ~/pi-cwd folder. */
  const openDefaultDirectory = useCallback(
    (purpose: CustomPathPurpose = "files") => openCreatedDirectory("/api/default-cwd", purpose),
    [openCreatedDirectory],
  );
  // The composer's bar asks through the sidebar's handle, which is made once.
  const openCreatedDirectoryRef = useRef(openCreatedDirectory);
  openCreatedDirectoryRef.current = openCreatedDirectory;

  /** The composer bar's "Use default directory": the validated folder goes to `onPicked`. */
  const openDefaultDirectoryForNewSession = useCallback((onPicked: (target: NewSessionTarget) => void) => {
    folderPickRef.current = onPicked;
    folderReturnFocusRef.current = null;
    void openCreatedDirectoryRef.current("/api/default-cwd", "new-session");
  }, []);

  /** The no-project page's "Starter project": the validated folder goes to `onPicked`. */
  const openStarterProjectForNewSession = useCallback((onPicked: (target: NewSessionTarget) => void) => {
    folderPickRef.current = onPicked;
    folderReturnFocusRef.current = null;
    void openCreatedDirectoryRef.current("/api/starter-project", "new-session");
  }, []);

  /** The picker's Cancel. */
  const cancel = useCallback(() => {
    // The composer's "Open another project…" puts focus back on its
    // control: the picker took it and leaves nothing behind.
    const opener = open === "new-session" ? folderReturnFocusRef.current : null;
    folderPickRef.current = null;
    folderReturnFocusRef.current = null;
    setOpen(false);
    setError(null);
    if (opener) focusAfterCommit(() => (opener.isConnected ? opener : null));
  }, [open, focusAfterCommit]);

  /**
   * A pick that names its project (the files' picker, a group's "+", the
   * composer's bar): a worktree or a pinned project without sessions has no
   * other source of identity yet.
   */
  const rememberProject = useCallback(({ cwd, projectKey, projectRoot }: NewSessionTarget) => {
    if (projectKey && projectRoot) setValidatedProject({ cwd, root: projectRoot, key: projectKey });
  }, []);

  return {
    open,
    value,
    error,
    validating,
    validatedProject,
    commit,
    openForFiles,
    openForNewSession,
    openDefaultDirectory,
    openDefaultDirectoryForNewSession,
    openStarterProjectForNewSession,
    cancel,
    rememberProject,
  };
}
