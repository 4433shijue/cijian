import { Cover, LastLine } from "./Studio";
import { CreateStory } from "./CreateStory";
import { MigrationNotice } from "./WorkPage";
import { useLayoutEffect, useState, useRef } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { BookOpen, Plus, Feather, SlidersHorizontal } from "lucide-react";
import { db } from "./db";
import { recentWork, useMobileLayout } from "./mobile-layout";
import { StarterWelcome } from "./Onboarding";
import { useStarter } from "./onboarding-state";
import { Modal } from "./Modal";
import { type Notice, date, Avatar, Empty } from "./LibraryUi";

let shelfReturn = {
  query: "",
  filterKind: "all",
  showArchived: false,
  filters: false,
  top: 0,
};
export function StoriesPage({ notify }: { notify: Notice }) {
  const mobile = useMobileLayout();
  const starter = useStarter();
  const showWelcome = starter.status === "new" || starter.status === "active";
  const stories =
    useLiveQuery(() => db.stories.orderBy("updated").reverse().toArray(), []) ||
    [];
  const roles = useLiveQuery(() => db.roles.toArray(), []) || [];
  const world = useLiveQuery(() => db.world.toArray(), []) || [];
  const [desktopKind, setDesktopKind] = useState("all");
  const [phoneShelf, setPhoneShelf] = useState(() => ({ ...shelfReturn }));
  const filterKind = mobile ? phoneShelf.filterKind : desktopKind;
  const setFilterKind = (v: string) =>
    mobile
      ? setPhoneShelf((s) => ({ ...s, filterKind: v }))
      : setDesktopKind(v);
  const [create, setCreate] = useState(false),
    [desktopQuery, setDesktopQuery] = useState(""),
    [desktopArchived, setDesktopArchived] = useState(false),
    [title, setTitle] = useState(""),
    [background, setBackground] = useState(""),
    [selected, setSelected] = useState<string[]>([]),
    [worldIds, setWorldIds] = useState<string[]>([]);
  const query = mobile ? phoneShelf.query : desktopQuery,
    showArchived = mobile ? phoneShelf.showArchived : desktopArchived;
  const setQuery = (v: string) =>
    mobile ? setPhoneShelf((s) => ({ ...s, query: v })) : setDesktopQuery(v);
  const setShowArchived = (v: boolean) =>
    mobile
      ? setPhoneShelf((s) => ({ ...s, showArchived: v }))
      : setDesktopArchived(v);
  const pendingTop = useRef(shelfReturn.top);
  useLayoutEffect(() => {
    if (mobile && stories.length && pendingTop.current) {
      window.scrollTo({ top: pendingTop.current, behavior: "instant" });
      pendingTop.current = 0;
    }
  }, [mobile, stories.length]);
  const lastId = recentWork();
  const resume =
    stories.find((s) => !s.archived && s.id === lastId) ||
    stories.find((s) => !s.archived);
  const needle = query.trim().toLocaleLowerCase();
  const visibleStories = stories.filter((s) => {
    if (!showArchived && s.archived) return false;
    if (filterKind !== "all" && s.kind !== filterKind) return false;
    return (
      !needle ||
      [s.title, s.background, ...s.roles.map((r) => r.name)]
        .join(" ")
        .toLocaleLowerCase()
        .includes(needle)
    );
  });
  return (
    <div
      className={mobile ? "page mobile-shelf" : "page"}
      onClickCapture={(e) => {
        if (mobile && (e.target as Element).closest('a[href^="#story/"]'))
          shelfReturn = { ...phoneShelf, top: scrollY };
      }}
    >
      <header className="page-heading">
        <div>
          <span className="eyebrow">A LITTLE ROOM FOR YOUR STORIES</span>
          <h1>故事在此间生长</h1>
          <p>你决定发生什么，让文字慢慢靠近那个瞬间。</p>
        </div>
        <button
          className="primary"
          data-guide="story-create"
          onClick={() => setCreate(true)}
        >
          <Plus size={18} />
          开启一个故事
        </button>
      </header>
      {resume && (mobile || !showWelcome) && (
        <a className="resume-work" href={"#story/" + resume.id}>
          <span>继续上次故事</span>
          <strong>{resume.title}</strong>
          <BookOpen size={23} />
        </a>
      )}
      {showWelcome ? (
        <StarterWelcome />
      ) : resume ? null : (
        <section className="hero">
          <div>
            <span className="eyebrow">只写这一刻 · 不替你决定后来</span>
            <h2>
              风经过书页，
              <br />
              他们正好在这里。
            </h2>
            <p>
              一段相遇，一句没说完的话。
              <br />
              用自己的角色，收藏想看的日常。
            </p>
            <button onClick={() => setCreate(true)}>
              从一个念头开始 <Feather size={16} />
            </button>
          </div>
          <span className="hero-caption">青绿之间 / 此间手记</span>
        </section>
      )}
      <div className="section-title">
        <h2>
          我的故事 <small>{visibleStories.length}</small>
        </h2>
        <div
          className="story-filters"
          data-expanded={mobile && phoneShelf.filters}
        >
          <select
            aria-label="作品类型"
            value={filterKind}
            onChange={(e) => setFilterKind(e.target.value)}
          >
            <option value="all">全部</option>
            <option value="novel">小说</option>
            <option value="phone">手机</option>
          </select>
          <input
            aria-label="搜索故事"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索故事或角色"
          />
          {mobile && (
            <button
              aria-label="筛选作品"
              title="筛选作品"
              aria-expanded={phoneShelf.filters}
              onClick={() =>
                setPhoneShelf((s) => ({ ...s, filters: !s.filters }))
              }
            >
              <SlidersHorizontal size={18} />
            </button>
          )}
          <label className="toggle compact">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
            />
            <span>显示归档</span>
          </label>
        </div>
      </div>
      <MigrationNotice />
      <div className="story-grid">
        {visibleStories.map((s, i) => (
          <a className="story-card" key={s.id} href={"#story/" + s.id}>
            <Cover story={s} />
            <div className="card-body">
              <div className="avatar-stack">
                {s.roles.map((r) => (
                  <Avatar key={r.id} role={r} size={32} />
                ))}
                <span>{s.roles.map((r) => r.name).join(" · ")}</span>
              </div>
              <LastLine story={s} />
              <footer>
                <span>{date(s.updated)}</span>
                <span>
                  <button
                    type="button"
                    className="text-button"
                    onClick={async (e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      await db.stories.update(s.id, {
                        archived: !s.archived,
                        updated: Date.now(),
                      });
                      notify(s.archived ? "故事已恢复" : "故事已归档");
                    }}
                  >
                    {s.archived ? "恢复" : "归档"}
                  </button>
                  <span aria-hidden="true"> · 翻开故事 ↗</span>
                </span>
              </footer>
            </div>
          </a>
        ))}
      </div>
      {!stories.length && <Empty>这里还空着，先开启一个故事吧。</Empty>}
      {create && (
        <Modal title="开启一个故事" onClose={() => setCreate(false)}>
          <CreateStory
            onCreated={(s) => {
              location.hash = "story/" + s.id;
              setCreate(false);
            }}
          />
        </Modal>
      )}
    </div>
  );
}
