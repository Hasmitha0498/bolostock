import { notFound } from "next/navigation";
import { getDb } from "@/lib/db/client";
import { getCurrentSession } from "@/lib/demo/current";
import { getVoiceStatus } from "@/lib/integrations/voice";
import { getDraft, isDraftExpired } from "@/lib/ledger/prepare";
import { draftInputSchema, type CommitResult, type UndoCommitResult, type UndoDraft, type ValidatedDraft } from "@/lib/ledger/types";
import { draftKind, type PlanCommitResult, type PlanDraft } from "@/lib/plan/types";
import { PlanReviewScreen, ReviewScreen, UndoReviewScreen } from "@/components/entry/review-screen";
import { EmptyState } from "@/components/shared/ui";
import Link from "next/link";

export const dynamic = "force-dynamic";
export const metadata = { title: "Is this correct?" };

export default async function ReviewPage(props: PageProps<"/entry/review/[draftId]">) {
  const { draftId } = await props.params;
  const session = await getCurrentSession();
  const draft = await getDraft(getDb(), session.id, draftId);
  if (!draft) notFound();
  if (draft.status === "CANCELLED") {
    return (
      <EmptyState title="This entry was cancelled." action={<Link href="/entry" className="btn btn-primary">Make an entry</Link>}>
        Nothing was saved.
      </EmptyState>
    );
  }
  const voice = await getVoiceStatus();
  const kind = draftKind(draft.proposal);
  if (kind === "UNDO") {
    return (
      <UndoReviewScreen
        key={draft.id}
        draft={draft.validated as UndoDraft}
        voiceLive={voice.live.available}
        committed={draft.status === "COMMITTED" ? (draft.result as UndoCommitResult) : null}
        expired={isDraftExpired(draft.expiresAt)}
      />
    );
  }
  if (kind !== "STOCK") {
    return (
      <PlanReviewScreen
        key={draft.id}
        draft={draft.validated as PlanDraft}
        voiceLive={voice.live.available}
        committed={draft.status === "COMMITTED" ? (draft.result as PlanCommitResult) : null}
        expired={isDraftExpired(draft.expiresAt)}
      />
    );
  }
  const proposal = draftInputSchema.safeParse(draft.proposal);
  return (
    <ReviewScreen
      key={draft.id}
      draft={draft.validated as ValidatedDraft}
      proposal={proposal.success ? proposal.data : null}
      voiceLive={voice.live.available}
      committed={draft.status === "COMMITTED" ? (draft.result as CommitResult) : null}
      expired={isDraftExpired(draft.expiresAt)}
    />
  );
}
