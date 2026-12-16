import { collections } from "@/lib/db/collections";
import { currentCohort } from "./programme";

export type AdminSnapshot = {
  cohortName: string | null;
  activeStudents: number;
  upcomingClasses: number;
  nextClass: { title: string; startsAt: Date } | null;
  publishedNews: number;
  draftNews: number;
  emailsQueued: number;
  emailsFailed: number;
  lastCron: { source: string; finishedAt: Date } | null;
  modulesTotal: number;
  modulesPublished: number;
  modulesDraft: number;
};

/**
 * Everything here is a real count against the database. A dashboard that shows
 * a number is a promise someone may act on, so nothing in this snapshot is
 * estimated, rounded up, or left at a placeholder zero.
 */
export async function adminSnapshot(): Promise<AdminSnapshot> {
  const { students, sessions, publications, notifications, cronRuns, modules } = await collections();
  const cohort = await currentCohort();
  const now = new Date();
  const cohortId = cohort?._id ?? null;

  const liveOrScheduled = { status: { $ne: "cancelled" as const }, startsAt: { $gte: now } };
  const [activeStudents, upcomingClasses, nextClass, publishedNews, draftNews, emailsQueued, emailsFailed, lastCron, modulesTotal, modulesPublished, modulesDraft] =
    await Promise.all([
      cohortId
        ? students.countDocuments({ cohortId, status: "active" })
        : students.countDocuments({ status: "active" }),
      cohortId
        ? sessions.countDocuments({ cohortId, ...liveOrScheduled })
        : sessions.countDocuments(liveOrScheduled),
      cohortId
        ? sessions.findOne({ cohortId, ...liveOrScheduled }, { sort: { startsAt: 1 } })
        : sessions.findOne(liveOrScheduled, { sort: { startsAt: 1 } }),
      publications.countDocuments({ status: "published" }),
      publications.countDocuments({ status: "draft" }),
      notifications.countDocuments({ emailStatus: "pending" }),
      notifications.countDocuments({ emailStatus: "failed" }),
      cronRuns.findOne({}, { sort: { finishedAt: -1 } }),
      modules.countDocuments({}),
      modules.countDocuments({ status: "published" }),
      modules.countDocuments({ status: "draft" }),
    ]);

  return {
    cohortName: cohort?.name ?? null,
    activeStudents,
    upcomingClasses,
    nextClass: nextClass ? { title: nextClass.title, startsAt: nextClass.startsAt } : null,
    publishedNews,
    draftNews,
    emailsQueued,
    emailsFailed,
    lastCron: lastCron ? { source: lastCron.source, finishedAt: lastCron.finishedAt } : null,
    modulesTotal,
    modulesPublished,
    modulesDraft,
  };
}
