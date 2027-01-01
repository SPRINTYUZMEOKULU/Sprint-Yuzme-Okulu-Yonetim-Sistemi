"use client";

import { formatDisplayDateTime, formatDatesInText } from "@/lib/dates/display";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";

import {
  markAllNotificationsRead,
  markNotificationRead,
  markNotificationUnread,
} from "./actions";

export type NotificationItem = {
  authorName?:string;
  reminderCompleted?:boolean;
  taskFinished?:boolean;
  id: string;
  title: string;
  body: string | null;
  message: string | null;
  category: string | null;
  notification_type: string;
  severity: string | null;
  priority: string | null;
  target_path: string | null;
  is_read: boolean;
  push_required: boolean;
  push_requested: boolean;
  push_sent: boolean;
  push_sent_at: string | null;
  created_at: string;
};

type FilterKey =
  | "all"
  | "unread"
  | "finished"
  | "staff"
  | "preregistration"
  | "attendance"
  | "finance"
  | "approvals"
  | "system";

type Props = {
  notifications: NotificationItem[];
};

function UiIcon({
  name,
  size = 18,
}: {
  name: string;
  size?: number;
}) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.9,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  switch (name) {
    case "grid":
      return <svg {...common}><rect x="4" y="4" width="6" height="6" rx="1.2"/><rect x="14" y="4" width="6" height="6" rx="1.2"/><rect x="4" y="14" width="6" height="6" rx="1.2"/><rect x="14" y="14" width="6" height="6" rx="1.2"/></svg>;
    case "dot":
      return <svg {...common}><circle cx="12" cy="12" r="3.2" fill="currentColor" stroke="none"/></svg>;
    case "plus":
      return <svg {...common}><path d="M12 5v14M5 12h14"/></svg>;
    case "check":
      return <svg {...common}><path d="m5 12 4 4L19 6"/></svg>;
    case "wallet":
      return <svg {...common}><path d="M4 7.5h15a1 1 0 0 1 1 1v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5v-11A1.5 1.5 0 0 1 5.5 5H17"/><path d="M15 12h5"/><circle cx="15.5" cy="12" r=".6" fill="currentColor" stroke="none"/></svg>;
    case "approve":
      return <svg {...common}><circle cx="12" cy="12" r="8.5"/><path d="m8.5 12 2.3 2.3 4.8-5"/></svg>;
    case "settings":
      return <svg {...common}><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1a1.7 1.7 0 0 0 1.9.3A1.7 1.7 0 0 0 10 3V2.8h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z"/></svg>;
    case "bell":
      return <svg {...common}><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 7h18s-3 0-3-7"/><path d="M10 20h4"/></svg>;
    case "folderOpen":
      return <svg {...common}><path d="M3.5 7.5h6l1.8 2H20a1.5 1.5 0 0 1 1.4 2l-2 6a2 2 0 0 1-1.9 1.4H5.2a2 2 0 0 1-1.9-2.6l1.5-4.5A2 2 0 0 1 6.7 10H20"/><path d="M3.5 7.5V6A1.5 1.5 0 0 1 5 4.5h4.3l1.7 2h5"/></svg>;
    case "arrowRight":
      return <svg {...common}><path d="M5 12h14"/><path d="m14 7 5 5-5 5"/></svg>;
    case "undo":
      return <svg {...common}><path d="M9 7 4 12l5 5"/><path d="M5 12h9a5 5 0 0 1 5 5v1"/></svg>;
    default:
      return <svg {...common}><circle cx="12" cy="12" r="8"/></svg>;
  }
}

const FILTERS: Array<{
  key: FilterKey;
  label: string;
  icon: string;
}> = [
  {
    key: "all",
    label: "Tümü",
    icon: "grid",
  },
  {
    key: "unread",
    label: "Okunmamış",
    icon: "dot",
  },
  {
    key:"finished",label:"Tamamlanan",icon:"check",
  },
  { key:"staff",label:"Personel",icon:"user" },
  {
    key: "preregistration",
    label: "Ön Kayıt",
    icon: "plus",
  },
  {
    key: "attendance",
    label: "Yoklama",
    icon: "check",
  },
  {
    key: "finance",
    label: "Finans",
    icon: "wallet",
  },
  {
    key: "approvals",
    label: "Onaylar",
    icon: "approve",
  },
  {
    key: "system",
    label: "Sistem",
    icon: "settings",
  },
];

function categoryLabel(category?: string | null) {
  switch (category) {
    case "preregistration":
      return "Ön Kayıt";

    case "students":
      return "Öğrenciler";

    case "attendance":
      return "Yoklama";

    case "finance":
      return "Finans";

    case "payment":
      return "Ödemeler";

    case "cash":
      return "Kasa";

    case "approvals":
      return "Onaylar";

    case "staff":
      return "Personel";

    case "accounts":
      return "Kullanıcılar";

    case "permissions":
      return "Yetkiler";

    case "schedule":
      return "Ders Programı";

    case "operations":
      return "Operasyon";

    case "reports":
      return "Raporlar";

    case "system":
      return "Sistem";

    default:
      return category || "Sistem";
  }
}

function severityLabel(severity?: string | null) {
  switch (severity) {
    case "success":
      return "Başarılı";

    case "warning":
      return "Uyarı";

    case "error":
    case "critical":
      return "Kritik";

    default:
      return "Bilgi";
  }
}

function severityClass(severity?: string | null) {
  switch (severity) {
    case "success":
      return "success";

    case "warning":
      return "warning";

    case "error":
    case "critical":
      return "critical";

    default:
      return "info";
  }
}

function formatDate(value: string) {
  try {
    return formatDisplayDateTime(new Date(value));
  } catch {
    return value;
  }
}

function categoryMatchesFinance(
  category: string | null
) {
  return [
    "finance",
    "payment",
    "cash",
  ].includes(category ?? "");
}

function filterNotification(
  notification: NotificationItem,
  filter: FilterKey
) {
  if (filter === "all") {
    return true;
  }

  if (filter === "finished") return Boolean(notification.taskFinished);
  if (filter === "unread") {
    return !notification.is_read;
  }

  if (filter === "finance") {
    return categoryMatchesFinance(
      notification.category
    );
  }

  return notification.category === filter;
}

export default function BildirimMerkeziClient({
  notifications,
}: Props) {
  const [activeFilter, setActiveFilter] =
    useState<FilterKey>(notifications.some(n=>!n.is_read)?"unread":"all");

  const [localNotifications, setLocalNotifications] =
    useState<NotificationItem[]>(notifications);

  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const [workingId, setWorkingId] =
    useState<string | null>(null);

  const [isPending, startTransition] =
    useTransition();

  const router = useRouter();
  useEffect(()=>{
    const params=new URLSearchParams(location.search);
    const focus=params.get("notice");
    const saved=FILTERS.find(x=>x.key===params.get("filter"));
    if(focus){
      setActiveFilter("all");
      const handle=requestAnimationFrame(()=>document.getElementById("notice-"+focus)?.scrollIntoView({block:"center"}));
      return ()=>cancelAnimationFrame(handle);
    }
    if(saved)setActiveFilter(saved.key);
  },[]);
  function changeFilter(key:FilterKey){
    const url=new URL(location.href);
    url.searchParams.delete("notice");url.hash="";url.searchParams.set("filter",key);
    history.replaceState(history.state,"",url);setActiveFilter(key);
  }
  useEffect(() => {
    setLocalNotifications(notifications);
  }, [notifications]);

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible" && !isPending) router.refresh();
    };
    const timer = window.setInterval(refresh, 20000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [router, isPending]);

  const filteredNotifications = useMemo(() => {
    return localNotifications.filter(
      (notification) =>
        filterNotification(
          notification,
          activeFilter
        )
    );
  }, [
    activeFilter,
    localNotifications,
  ]);

  const unreadCount = useMemo(() => {
    return localNotifications.filter(
      (notification) => !notification.is_read
    ).length;
  }, [localNotifications]);

  const clearFeedbackLater = () => {
    window.setTimeout(() => {
      setFeedback(null);
    }, 3500);
  };

  const handleMarkRead = (
    notificationId: string
  ) => {
    setFeedback(null);
    setWorkingId(notificationId);

    startTransition(async () => {
      const result =
        await markNotificationRead(
          notificationId
        );

      if (result.ok) {
        setLocalNotifications(
          (current) =>
            current.map(
              (notification) =>
                notification.id ===
                notificationId
                  ? {
                      ...notification,
                      is_read: true,
                    }
                  : notification
            )
        );

        setFeedback({
          type: "success",
          text: result.message,
        });
      } else {
        setFeedback({
          type: "error",
          text: result.message,
        });
      }

      setWorkingId(null);
      clearFeedbackLater();
    });
  };

  const handleMarkUnread = (
    notificationId: string
  ) => {
    setFeedback(null);
    setWorkingId(notificationId);

    startTransition(async () => {
      const result =
        await markNotificationUnread(
          notificationId
        );

      if (result.ok) {
        setLocalNotifications(
          (current) =>
            current.map(
              (notification) =>
                notification.id ===
                notificationId
                  ? {
                      ...notification,
                      is_read: false,
                    }
                  : notification
            )
        );

        setFeedback({
          type: "success",
          text: result.message,
        });
      } else {
        setFeedback({
          type: "error",
          text: result.message,
        });
      }

      setWorkingId(null);
      clearFeedbackLater();
    });
  };

  const handleMarkAllRead = () => {
    setFeedback(null);
    setWorkingId("__all__");

    startTransition(async () => {
      const result =
        await markAllNotificationsRead();

      if (result.ok) {
        setLocalNotifications(
          (current) =>
            current.map(
              (notification) => ({
                ...notification,
                is_read: true,
              })
            )
        );

        setFeedback({
          type: "success",
          text: result.message,
        });
      } else {
        setFeedback({
          type: "error",
          text: result.message,
        });
      }

      setWorkingId(null);
      clearFeedbackLater();
    });
  };

  return (
    <>
      <section className="notification-panel">
        <div className="notification-header">
          <div>
            <div className="notification-title-row">
              <h2>{FILTERS.find(item=>item.key===activeFilter)?.label} · Bildirimler</h2>

              {unreadCount > 0 ? (
                <span className="unread-counter" aria-live="polite">
                  {unreadCount} okunmamış
                </span>
              ) : (
                <span className="all-read-counter">
                  Tümü okundu
                </span>
              )}
            </div>

            <p>
              SprintOS bildirimlerini filtreleyin ve
              işlem durumlarını yönetin.
            </p>
          </div>

          <button
            type="button"
            className="mark-all-button"
            onClick={handleMarkAllRead}
            disabled={
              isPending ||
              unreadCount === 0
            }
          >
            <span className="button-icon">
              ✓✓
            </span>

            <span>
              {workingId === "__all__"
                ? "İşleniyor..."
                : "Tümünü Okundu Yap"}
            </span>
          </button>
        </div>

        {feedback ? (
          <div
            className={`feedback-box ${feedback.type}`}
          >
            <span className="feedback-icon">
              {feedback.type ===
              "success"
                ? "✓"
                : "!"}
            </span>

            <span>
              {feedback.text}
            </span>
          </div>
        ) : null}

        <div className="filter-wrapper">
          <div className="filter-label">
            Görünüm
          </div>

          <div className="filter-list">
            {FILTERS.map((filter) => {
              const isActive =
                activeFilter === filter.key;

              const count =
                filter.key === "all"
                  ? localNotifications.length
                  : localNotifications.filter(
                      (notification) =>
                        filterNotification(
                          notification,
                          filter.key
                        )
                    ).length;

              return (
                <button
                  key={filter.key}
                  type="button"
                  onClick={() =>
                    changeFilter(filter.key)
                  }
                  className={`filter-button ${
                    isActive ? "active" : ""
                  }`}
                  aria-pressed={isActive}
                >
                  <span className="filter-icon">
                    <UiIcon name={filter.icon} size={15} />
                  </span>

                  <span>
                    {filter.label}
                  </span>

                  <span
                    className={`filter-count ${
                      isActive
                        ? "active"
                        : ""
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="result-bar">
          <div>
            <strong>
              {
                FILTERS.find(
                  (item) =>
                    item.key ===
                    activeFilter
                )?.label
              }
            </strong>

            <span>
              {" "}
              filtresinde{" "}
              {
                filteredNotifications.length
              }{" "}
              bildirim gösteriliyor.
            </span>
          </div>

          {activeFilter !== "all" ? (
            <button
              type="button"
              className="clear-filter-button"
              onClick={() =>
                setActiveFilter("all")
              }
            >
              Filtreyi Temizle
            </button>
          ) : null}
        </div>

        {filteredNotifications.length ===
        0 ? (
          <div className="empty-state">
            <div className="empty-icon">
              🔔
            </div>

            <h3>
              Bu filtrede bildirim yok
            </h3>

            <p>
              Seçtiğiniz kategoriye ait
              görüntülenecek bildirim
              bulunmuyor.
            </p>

            <button
              type="button"
              className="empty-button"
              onClick={() =>
                setActiveFilter("all")
              }
            >
              Tüm Bildirimleri Göster
            </button>
          </div>
        ) : (
          <div className="notification-list">
            {filteredNotifications.map(
              (notification) => {
                const content =
                  notification.body ||
                  notification.message ||
                  "Bildirim ayrıntısı bulunmuyor.";

                const currentlyWorking =
                  workingId ===
                  notification.id;

                return (
                  <article
                    key={notification.id} id={"notice-"+notification.id}
                    className={`notification-card ${
                      !notification.is_read
                        ? "unread"
                        : "read"
                    }`}
                  >
                    <div
                      className={`notification-state-icon ${
                        notification.is_read
                          ? "read"
                          : "unread"
                      }`}
                    >
                      <UiIcon
                        name={notification.is_read ? "check" : "bell"}
                        size={18}
                      />
                    </div>

                    <div className="notification-content">
                      <div className="notification-meta">
                        <div className="notification-badges">
                          <span className="category-badge">
                            {categoryLabel(
                              notification.category
                            )}
                          </span>

                          <span
                            className={`severity-badge ${severityClass(
                              notification.severity
                            )}`}
                          >
                            {severityLabel(
                              notification.severity
                            )}
                          </span>

                          {!notification.is_read ? (
                            <span className="new-badge">
                              Yeni
                            </span>
                          ) : null}

                          {notification.push_sent ? (
                            <span className="push-badge">
                              📱 Push
                            </span>
                          ) : null}
                        </div>

                        <time>
                          {formatDate(
                            notification.created_at
                          )}
                        </time>
                      </div>

                      {notification.authorName&&<p style={{fontSize:12,color:"#52647a"}}>Yazan: <strong>{notification.authorName}</strong></p>}
                      {notification.taskFinished&&<span className="status-badge">✓ İşlem tamamlandı</span>}
                      <h3>
                        {formatDatesInText(notification.title)}
                      </h3>

                      <p>
                        {formatDatesInText(content)}
                      </p>

                      <div className="notification-actions">
                        {notification.target_path && !notification.taskFinished ? (
                          <Link
  href={notification.target_path}
  className="open-record-button"
  onClick={() => {
    if (!notification.is_read && !["payment_due", "renewal_decision_required"].includes(notification.notification_type)) {
     handleMarkRead(notification.id);
    }
  }}
>
  <UiIcon name="folderOpen" size={16} />
  <span>İşlemi aç</span>
  <span className="open-record-arrow" aria-hidden="true">
    <UiIcon name="arrowRight" size={15} />
  </span>
</Link>
                        ) : null}

                        {notification.taskFinished ? null : ["payment_due", "renewal_decision_required"].includes(notification.notification_type) ? (
                          <span className="status-badge">{notification.is_read ? "İşlem kapandı" : "İşlem bekliyor"}</span>
                        ) : !notification.is_read ? (
                          <button
                            type="button"
                            className="state-button read-button"
                            disabled={
                              isPending &&
                              currentlyWorking
                            }
                            onClick={() =>
                              handleMarkRead(
                                notification.id
                              )
                            }
                          >
                            <span className="action-icon"><UiIcon name="check" size={15} /></span>

                            <span>
                              {currentlyWorking
                                ? "İşleniyor..."
                                : "Okundu Yap"}
                            </span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="state-button unread-button"
                            disabled={
                              isPending &&
                              currentlyWorking
                            }
                            onClick={() =>
                              handleMarkUnread(
                                notification.id
                              )
                            }
                          >
                            <span className="action-icon"><UiIcon name="undo" size={15} /></span>

                            <span>
                              {currentlyWorking
                                ? "İşleniyor..."
                                : "Okunmadı Yap"}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              }
            )}
          </div>
        )}
      </section>

      <style jsx>{`
        .notification-panel {
          background: linear-gradient(
            180deg,
            #ffffff 0%,
            #fbfdff 100%
          );
          border: 1px solid #dfe7f2;
          border-radius: 24px;
          padding: 24px;
          box-shadow:
            0 18px 50px
              rgba(26, 52, 92, 0.06),
            0 2px 8px
              rgba(26, 52, 92, 0.03);
        }

        .notification-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 20px;
          padding-bottom: 20px;
          border-bottom: 1px solid
            #edf1f7;
        }

        .notification-title-row {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }

        .notification-header h2 {
          margin: 0;
          color: #10213e;
          font-size: 20px;
          font-weight: 900;
          letter-spacing: -0.3px;
        }

        .notification-header p {
          margin: 6px 0 0;
          color: #75839a;
          font-size: 12px;
          line-height: 1.55;
        }

        .unread-counter,
        .all-read-counter {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-height: 26px;
          padding: 0 10px;
          border-radius: 999px;
          font-size: 10px;
          font-weight: 900;
        }

        .unread-counter {
          background: #fff0e6;
          color: #d05a16;
          border: 1px solid #ffd9c0;
        }

        .all-read-counter {
          background: #e9f8ef;
          color: #198754;
          border: 1px solid #cdebd9;
        }

        button,
        a {
          -webkit-tap-highlight-color: transparent;
        }

        .mark-all-button {
          min-height: 46px;
          border: 1px solid #d6e4ff;
          border-radius: 14px;
          background: linear-gradient(
            135deg,
            #176be8,
            #0753c8
          );
          color: white;
          padding: 0 17px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          font-size: 12px;
          font-weight: 900;
          cursor: pointer;
          box-shadow:
            0 10px 24px
              rgba(19, 96, 220, 0.22),
            inset 0 1px 0
              rgba(255, 255, 255, 0.2);
          transition:
            transform 0.14s ease,
            box-shadow 0.14s ease,
            background 0.14s ease;
        }

        .mark-all-button:hover:not(
            :disabled
          ) {
          transform: translateY(-2px);
          box-shadow:
            0 14px 28px
              rgba(19, 96, 220, 0.28);
        }

        .mark-all-button:active:not(
            :disabled
          ) {
          transform: translateY(1px)
            scale(0.98);
          box-shadow:
            0 4px 12px
              rgba(19, 96, 220, 0.2),
            inset 0 3px 8px
              rgba(0, 0, 0, 0.12);
        }

        .mark-all-button:disabled {
          background: #d9e1ec;
          color: #93a0b3;
          border-color: #d9e1ec;
          box-shadow: none;
          cursor: not-allowed;
        }

        .button-icon {
          font-size: 14px;
        }

        .feedback-box {
          margin-top: 16px;
          border-radius: 14px;
          padding: 13px 15px;
          display: flex;
          align-items: center;
          gap: 10px;
          font-size: 12px;
          font-weight: 800;
        }

        .feedback-box.success {
          background: #ebf9f1;
          color: #147a48;
          border: 1px solid #ccebd9;
        }

        .feedback-box.error {
          background: #fff0ee;
          color: #c84035;
          border: 1px solid #ffd4cf;
        }

        .feedback-icon {
          width: 24px;
          height: 24px;
          border-radius: 50%;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          background: rgba(
            255,
            255,
            255,
            0.7
          );
          font-weight: 950;
        }

        .filter-wrapper {
          padding: 20px 0 16px;
        }

        .filter-label {
          color: #8390a5;
          font-size: 10px;
          font-weight: 900;
          text-transform: uppercase;
          letter-spacing: 1px;
          margin-bottom: 10px;
        }

        .filter-list {
          display: flex;
          flex-wrap: wrap;
          gap: 9px;
        }

        .filter-button {
          min-height: 40px;
          border: 1px solid #dbe4f0;
          border-radius: 13px;
          background: #ffffff;
          color: #566780;
          padding: 0 12px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 7px;
          font-size: 11px;
          font-weight: 900;
          cursor: pointer;
          box-shadow:
            0 2px 5px
              rgba(26, 52, 92, 0.025);
          transition:
            transform 0.13s ease,
            color 0.13s ease,
            background 0.13s ease,
            border-color 0.13s ease,
            box-shadow 0.13s ease;
        }

        .filter-button:hover {
          color: #135fcf;
          background: #f4f8ff;
          border-color: #bcd3f6;
          transform: translateY(-1px);
          box-shadow:
            0 7px 18px
              rgba(25, 83, 162, 0.08);
        }

        .filter-button:active {
          transform: translateY(1px)
            scale(0.97);
          box-shadow:
            inset 0 3px 7px
              rgba(22, 64, 126, 0.09);
        }

        .filter-button.active {
          background: linear-gradient(
            135deg,
            #176eea,
            #0855cb
          );
          border-color: #0754cb;
          color: #ffffff;
          box-shadow:
            0 10px 23px
              rgba(21, 98, 219, 0.22),
            inset 0 1px 0
              rgba(255, 255, 255, 0.18);
        }

        .filter-button.active:hover {
          color: #ffffff;
          background: linear-gradient(
            135deg,
            #1166df,
            #064cb9
          );
        }

        .filter-icon {
          width: 22px;
          height: 22px;
          border-radius: 7px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          color: currentColor;
          background: #f4f7fb;
          border: 1px solid #e8edf4;
        }

        .filter-button.active .filter-icon {
          background: rgba(255,255,255,.15);
          border-color: rgba(255,255,255,.14);
        }

        .filter-count {
          min-width: 22px;
          height: 22px;
          padding: 0 6px;
          border-radius: 999px;
          background: #f0f3f8;
          color: #7d899b;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-size: 9px;
          font-weight: 950;
        }

        .filter-count.active {
          background: rgba(
            255,
            255,
            255,
            0.2
          );
          color: #ffffff;
        }

        .result-bar {
          min-height: 45px;
          margin-bottom: 12px;
          border-radius: 13px;
          background: #f7f9fc;
          border: 1px solid #edf1f6;
          padding: 0 13px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          color: #77849a;
          font-size: 10px;
        }

        .result-bar strong {
          color: #364b69;
        }

        .clear-filter-button {
          border: 0;
          background: transparent;
          color: #1264df;
          font-size: 10px;
          font-weight: 900;
          cursor: pointer;
          padding: 8px 4px;
          transition:
            color 0.14s ease,
            transform 0.14s ease;
        }

        .clear-filter-button:hover {
          color: #0746a7;
        }

        .clear-filter-button:active {
          transform: scale(0.95);
        }

        .notification-list {
          display: grid;
          gap: 11px;
        }

        .notification-card {
          position: relative;
          display: flex;
          gap: 14px;
          border-radius: 17px;
          padding: 17px;
          overflow: hidden;
          transition:
            transform 0.15s ease,
            border-color 0.15s ease,
            box-shadow 0.15s ease,
            background 0.15s ease;
        }

        .notification-card:hover {
          transform: translateY(-1px);
        }

        .notification-card.unread {
          background: linear-gradient(
            135deg,
            #f8fbff 0%,
            #f4f8ff 100%
          );
          border: 1px solid #cbdffc;
          box-shadow:
            0 5px 18px
              rgba(32, 99, 194, 0.06);
        }

        .notification-card.unread::before {
          content: "";
          position: absolute;
          top: 0;
          left: 0;
          bottom: 0;
          width: 4px;
          background: linear-gradient(
            180deg,
            #1773f2,
            #0a55c7
          );
        }

        .notification-card.read {
          background: #ffffff;
          border: 1px solid #e7ecf3;
        }

        .notification-card.read:hover {
          border-color: #d5deea;
          box-shadow:
            0 6px 17px
              rgba(31, 55, 91, 0.05);
        }

        .notification-state-icon {
          width: 44px;
          height: 44px;
          flex: 0 0 44px;
          border-radius: 14px;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 17px;
          font-weight: 900;
        }

        .notification-state-icon.unread {
          background: linear-gradient(
            135deg,
            #e8f2ff,
            #dceaff
          );
          color: #1465dc;
          box-shadow:
            inset 0 0 0 1px #cfe1fb;
        }

        .notification-state-icon.read {
          background: #edf8f2;
          color: #21965e;
        }

        .notification-content {
          flex: 1;
          min-width: 0;
        }

        .notification-meta {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          flex-wrap: wrap;
        }

        .notification-badges {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }

        .category-badge,
        .severity-badge,
        .new-badge,
        .push-badge {
          min-height: 23px;
          padding: 0 8px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          border-radius: 999px;
          font-size: 9px;
          font-weight: 950;
        }

        .category-badge {
          background: #e6f0ff;
          color: #0e5fd4;
        }

        .severity-badge.info {
          background: #f0f3f7;
          color: #69768a;
        }

        .severity-badge.success {
          background: #e9f8ef;
          color: #18814e;
        }

        .severity-badge.warning {
          background: #fff4df;
          color: #b36a07;
        }

        .severity-badge.critical {
          background: #ffeceb;
          color: #c74338;
        }

        .new-badge {
          background: #fff0e6;
          color: #cf5918;
        }

        .push-badge {
          background: #e9f8ef;
          color: #17804d;
        }

        time {
          color: #98a4b5;
          font-size: 9px;
          font-weight: 700;
        }

        .notification-content h3 {
          color: #152844;
          margin: 10px 0 5px;
          font-size: 14px;
          line-height: 1.4;
          font-weight: 900;
        }

        .notification-content p {
          color: #6d7b91;
          margin: 0;
          font-size: 11px;
          line-height: 1.6;
        }

        .notification-actions {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          margin-top: 13px;
        }

        .open-record-button,
        .state-button {
          min-height: 37px;
          border-radius: 11px;
          padding: 0 11px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 7px;
          font-size: 10px;
          font-weight: 900;
          text-decoration: none;
          cursor: pointer;
          transition:
            transform 0.13s ease,
            box-shadow 0.13s ease,
            background 0.13s ease,
            border-color 0.13s ease;
        }

        :global(a.open-record-button) {
          min-height: 40px;
          padding: 0 12px 0 13px;
          border-radius: 12px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          background: linear-gradient(135deg, #176de9, #0753c8);
          color: #ffffff !important;
          border: 1px solid #0753c8;
          text-decoration: none !important;
          font-size: 10px;
          font-weight: 900;
          letter-spacing: .05px;
          box-shadow:
            0 7px 16px rgba(18, 100, 232, 0.18),
            inset 0 1px 0 rgba(255,255,255,.2);
          cursor: pointer;
          transition:
            transform 0.13s ease,
            box-shadow 0.13s ease,
            background 0.13s ease;
        }

        :global(a.open-record-button:visited) {
          color: #ffffff !important;
        }

        :global(a.open-record-button:hover) {
          color: #ffffff !important;
          background: linear-gradient(135deg, #1064dd, #0648b7);
          text-decoration: none !important;
          box-shadow:
            0 10px 20px rgba(18, 100, 232, 0.23);
          transform: translateY(-1px);
        }

        :global(a.open-record-button:active) {
          transform: translateY(1px) scale(0.98);
          box-shadow:
            inset 0 3px 8px rgba(0, 0, 0, 0.12);
        }

        :global(.open-record-arrow) {
          width: 23px;
          height: 23px;
          border-radius: 8px;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          background: rgba(255,255,255,.14);
        }

        .action-icon {
          display: inline-flex;
          align-items: center;
          justify-content: center;
        }

        .state-button {
          border: 1px solid;
        }

        .read-button {
          background: #ecf8f2;
          color: #187b4c;
          border-color: #caead8;
        }

        .read-button:hover {
          background: #dcf3e7;
          border-color: #a8dbbf;
          transform: translateY(-1px);
          box-shadow:
            0 7px 16px
              rgba(30, 133, 83, 0.1);
        }

        .unread-button {
          background: #f5f7fb;
          color: #5e6f87;
          border-color: #dde4ee;
        }

        .unread-button:hover {
          background: #edf2fa;
          border-color: #cbd8e8;
          color: #2c527d;
          transform: translateY(-1px);
        }

        .state-button:active {
          transform: translateY(1px)
            scale(0.97);
          box-shadow:
            inset 0 3px 7px
              rgba(20, 48, 82, 0.09);
        }

        .state-button:disabled {
          opacity: 0.58;
          cursor: wait;
          transform: none;
        }

        .empty-state {
          padding: 65px 20px;
          border: 1px dashed #dbe3ef;
          border-radius: 18px;
          background: #fbfcfe;
          text-align: center;
        }

        .empty-icon {
          font-size: 32px;
          margin-bottom: 10px;
        }

        .empty-state h3 {
          margin: 0;
          color: #263955;
          font-size: 16px;
          font-weight: 900;
        }

        .empty-state p {
          max-width: 430px;
          margin: 8px auto 16px;
          color: #8490a3;
          font-size: 11px;
          line-height: 1.6;
        }

        .empty-button {
          min-height: 39px;
          border: 1px solid #d8e3f2;
          border-radius: 11px;
          background: white;
          color: #145fcf;
          padding: 0 13px;
          font-size: 10px;
          font-weight: 900;
          cursor: pointer;
          transition:
            transform 0.13s ease,
            background 0.13s ease,
            box-shadow 0.13s ease;
        }

        .empty-button:hover {
          background: #f2f7ff;
          box-shadow:
            0 7px 15px
              rgba(17, 83, 166, 0.08);
          transform: translateY(-1px);
        }

        .empty-button:active {
          transform: translateY(1px)
            scale(0.97);
        }

        @media (max-width: 800px) {
          .notification-panel {
            padding: 16px;
            border-radius: 19px;
          }

          .notification-header {
            align-items: stretch;
            flex-direction: column;
          }

          .mark-all-button {
            width: 100%;
          }

          .filter-list {
            display: grid;
            grid-template-columns:
              repeat(2, minmax(0, 1fr));
          }

          .filter-button {
            width: 100%;
          }

          .notification-card {
            padding: 14px;
            gap: 10px;
          }

          .notification-state-icon {
            width: 38px;
            height: 38px;
            flex-basis: 38px;
            border-radius: 12px;
          }

          .notification-meta {
            align-items: flex-start;
            flex-direction: column;
            gap: 7px;
          }

          .notification-actions {
            display: grid;
            grid-template-columns:
              1fr;
          }

          .open-record-button,
          .state-button {
            width: 100%;
          }

          .result-bar {
            align-items: flex-start;
            flex-direction: column;
            padding: 10px 12px;
          }
        }

        @media (max-width: 430px) {
          .filter-list {
            grid-template-columns:
              1fr;
          }

          .notification-panel {
            padding: 13px;
          }
        }
      `}</style>
    </>
  );
}
