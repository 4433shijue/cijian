import { AutomationTaskbar } from "./PhoneAutomation";
import { WorkPage } from "./WorkPage";
import { useEffect, useState } from "react";
import { BookOpen, Users, Leaf, Settings } from "lucide-react";
import "./mobile-play.css";
import { StarterNav, StarterPage } from "./Onboarding";
import brandMark from "./assets/cijian-avatar-v1.webp";
import { StoriesPage } from "./ShelfPage";
import { RolesPage } from "./CharactersPage";
import { WorldPage } from "./WorldPage";
import { StoryPage } from "./StoryPage";
import { SettingsPage } from "./SettingsPage";

export default function App() {
  const [route, setRoute] = useState(location.hash.slice(1) || "stories");
  const [notice, setNotice] = useState("");
  const [fatal, setFatal] = useState("");
  const [readingStory, setReadingStory] = useState("");
  const reading = !!readingStory && route === "story/" + readingStory;
  useEffect(() => {
    const fn = () => {
      setRoute(location.hash.slice(1) || "stories");
      setReadingStory("");
    };
    addEventListener("hashchange", fn);
    return () => removeEventListener("hashchange", fn);
  }, []);
  useEffect(() => {
    const handler = (e: PromiseRejectionEvent) => {
      setFatal(
        "未能保存或完成操作 · " + (e.reason?.message || String(e.reason)),
      );
      e.preventDefault();
    };
    addEventListener("unhandledrejection", handler);
    return () => removeEventListener("unhandledrejection", handler);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 6000);
    return () => clearTimeout(t);
  }, [notice]);
  const section =
    route.startsWith("story/") || route === "start" ? "stories" : route;
  const nav = [
    ["stories", "故事", BookOpen],
    ["roles", "角色", Users],
    ["world", "世界书", Leaf],
    ["settings", "设置", Settings],
  ] as const;
  return (
    <div className={"app" + (reading ? " is-reading" : "")}>
      <aside className="sidebar" data-guide="sidebar">
        <a className="brand" href="#stories">
          <img
            className="brand-mark"
            src={brandMark}
            alt=""
            width={48}
            height={48}
          />
          <strong>
            此间<small>角色小剧场</small>
          </strong>
        </a>
        <p className="sidebar-note">
          把故事留在
          <br />
          你想看的那一刻。
        </p>
        <nav>
          {nav.map(([id, label, Icon]) => (
            <a
              key={id}
              href={"#" + id}
              data-guide={id}
              className={section === id ? "active" : ""}
            >
              <Icon size={21} />
              <span>{label}</span>
            </a>
          ))}
        </nav>
        <StarterNav />
        <div className="local-note">
          <i /> 故事保存在这台设备
          <br />
          <small>偶尔备份，让记忆有处可寻。</small>
        </div>
      </aside>
      <main>
        {fatal && (
          <div className="error sticky" role="alert">
            {fatal}
            <button onClick={() => setFatal("")}>知道了</button>
          </div>
        )}
        {route === "start" ? (
          <StarterPage notify={setNotice} />
        ) : route.startsWith("story/") ? (
          <WorkPage
            novel={StoryPage}
            key={route.slice(6)}
            id={route.slice(6)}
            notify={setNotice}
            reading={reading}
            onReadingChange={(value) =>
              setReadingStory(value ? route.slice(6) : "")
            }
          />
        ) : section === "roles" ? (
          <RolesPage notify={setNotice} />
        ) : section === "world" ? (
          <WorldPage notify={setNotice} />
        ) : section === "settings" ? (
          <SettingsPage notify={setNotice} />
        ) : (
          <StoriesPage notify={setNotice} />
        )}
      </main>
      <AutomationTaskbar />
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
    </div>
  );
}
