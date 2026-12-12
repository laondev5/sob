import { redirect } from "next/navigation";

/**
 * Assessments now live as the second tab of the merged coursework desk. The old
 * route stays as a redirect so bookmarked links, notification hrefs and the exam
 * runner's "back" link all keep working.
 */
export const dynamic = "force-dynamic";

export default function AssessmentsRedirectPage() {
  redirect("/portal/assignments?tab=assessments");
}
