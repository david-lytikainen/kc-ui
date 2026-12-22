import { FormEvent, memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { commentPageSize, orderApi, OrderComment } from "../api";
import LoadingStatus from "./LoadingStatus";
import PendingButton from "./PendingButton";

type Props = { orderNumber: string; customerName: string; viewerIsAdmin: boolean; authToken?: string };

export default memo(function OrderComments({ orderNumber, customerName, viewerIsAdmin, authToken }: Props) {
  const [comments, setComments] = useState<OrderComment[]>([]);
  const [linked, setLinked] = useState<OrderComment>();
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [hasEarlier, setHasEarlier] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState("");
  const [commentSubmitError, setCommentSubmitError] = useState("");
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);
  const [pendingCommentChange, setPendingCommentChange] = useState<"save" | "delete" | null>(null);
  const [pendingEmailCommentIds, setPendingEmailCommentIds] = useState<number[]>([]);
  const [sentId, setSentId] = useState<number>();
  const [editingCommentId, setEditingCommentId] = useState<number | null>(null);
  const [confirmingDeleteCommentId, setConfirmingDeleteCommentId] = useState<number | null>(null);
  const [editingBody, setEditingBody] = useState("");
  const [commentsOpen, setCommentsOpen] = useState(() => window.location.hash.startsWith("#comment-"));
  const commentList = useRef<HTMLDivElement>(null);
  const hasScrolledComments = useRef(false);
  const scrollAnchor = useRef<number | undefined>(undefined);

  const loadComments = useCallback(async (beforeId?: number) => {
    setLoading(true);
    setLoadError("");
    try {
      const page = await orderApi.listComments(orderNumber, beforeId);
      const batch = page.slice(-commentPageSize);
      const linkedId = Number(window.location.hash.match(/^#comment-(\d+)$/)?.[1]);
      if (!beforeId && linkedId && page.length > commentPageSize && !batch.some(comment => comment.id === linkedId)) {
        const [target] = await orderApi.listComments(orderNumber, undefined, [linkedId]);
        setLinked(target);
      }
      if (beforeId && commentList.current) {
        scrollAnchor.current = commentList.current.scrollHeight - commentList.current.scrollTop;
      }
      setLinked(target => batch.some(comment => comment.id === target?.id) ? undefined : target);
      setHasEarlier(page.length > commentPageSize);
      setComments(current => beforeId ? [...batch, ...current] : batch);
      setLoaded(true);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Unable to load comments.");
    } finally {
      setLoading(false);
    }
  }, [orderNumber]);

  useEffect(() => {
    if (commentsOpen && !loaded) void loadComments();
  }, [commentsOpen, loaded, loadComments]);

  useEffect(() => {
    if (!pendingEmailCommentIds.length) return;
    let cancelled = false;
    let attempts = 0;
    async function checkDelivery() {
      attempts++;
      try {
        const updates = await orderApi.listComments(orderNumber, undefined, pendingEmailCommentIds);
        if (cancelled) return;
        const finished = updates.filter(comment => comment.emailSentAt || comment.emailError);
        if (finished.length) {
          setComments(current => current.map(comment => {
            const update = finished.find(item => item.id === comment.id);
            return update ? { ...comment, emailSentAt: update.emailSentAt, emailError: update.emailError } : comment;
          }));
          const sent = finished.filter(item => item.emailSentAt);
          if (sent.length) setSentId(sent[sent.length - 1].id);
          setPendingEmailCommentIds(current => current.filter(id => !finished.some(item => item.id === id)));
          return;
        }
      } catch {
        // Transient network errors get the same bounded retries as pending mail.
      }
      if (cancelled) return;
      if (attempts < 10) timeout = window.setTimeout(checkDelivery, 1500);
      else setPendingEmailCommentIds([]);
    }
    let timeout = window.setTimeout(checkDelivery, 1500);
    return () => {
      cancelled = true;
      window.clearTimeout(timeout);
    };
  }, [orderNumber, pendingEmailCommentIds]);

  useEffect(() => {
    if (!sentId) return;
    const timeout = window.setTimeout(() => setSentId(undefined), 5000);
    return () => window.clearTimeout(timeout);
  }, [sentId]);

  const ownRole = viewerIsAdmin ? "admin" : "customer";
  const lastComment = comments[comments.length - 1];
  const lastCommentId = lastComment?.id;
  const lastOwnCommentId = lastComment?.authorRole === ownRole && lastComment.id > 0 ? lastComment.id : null;


  useLayoutEffect(() => {
    const list = commentList.current;
    if (list && scrollAnchor.current !== undefined) {
      list.scrollTop = list.scrollHeight - scrollAnchor.current;
      scrollAnchor.current = undefined;
    }
  }, [comments]);

  useLayoutEffect(() => {
    const list = commentList.current;
    if (!commentsOpen || !list) return;

    const linkedComment = hasScrolledComments.current ? null : document.getElementById(window.location.hash.slice(1));
    list.scrollTop = linkedComment && list.contains(linkedComment) ? linkedComment.offsetTop : list.scrollHeight;
    if (linkedComment && list.contains(linkedComment)) list.scrollIntoView({ block: "nearest" });
    hasScrolledComments.current = true;
  }, [commentsOpen, lastCommentId, editingCommentId, confirmingDeleteCommentId]);


  const clearFeedback = () => {
    setMessage("");
    setCommentSubmitError("");
  };

  const handleCommentSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem("body") as HTMLTextAreaElement;
    const nextBody = input.value.trim();
    if (!nextBody || isSubmittingComment || pendingCommentChange) return;
    const id = -Date.now();
    const now = new Date().toISOString();
    clearFeedback();
    setIsSubmittingComment(true);
    setComments(current => [...current, { id, authorRole: ownRole, body: nextBody, emailSentAt: null, emailError: null, createdAt: now, updatedAt: now }]);
    input.value = "";
    try {
      const saved = await orderApi.createComment(orderNumber, nextBody, authToken);
      setComments(current => current.map(comment => comment.id === id ? saved : comment));
      setPendingEmailCommentIds(current => [...current, saved.id]);
    } catch (error) {
      setComments(current => current.filter(comment => comment.id !== id));
      input.value = nextBody;
      setCommentSubmitError(error instanceof Error ? error.message : "Unable to add comment.");
    } finally {
      setIsSubmittingComment(false);
    }
  };

  const handleCommentSave = async (commentId: number) => {
    if (commentId !== lastOwnCommentId || pendingCommentChange || isSubmittingComment) return;
    setPendingCommentChange("save");
    try {
      clearFeedback();
      const saved = await orderApi.updateComment(orderNumber, commentId, editingBody, authToken);
      setComments(current => current.map(comment => comment.id === commentId ? saved : comment));
      setEditingCommentId(null);
      setMessage("Comment updated.");
    } catch (nextError) {
      setCommentSubmitError(nextError instanceof Error ? nextError.message : "Unable to update comment.");
    } finally {
      setPendingCommentChange(null);
    }
  };

  const handleCommentDelete = async (commentId: number) => {
    if (commentId !== lastOwnCommentId || pendingCommentChange || isSubmittingComment) return;
    setPendingCommentChange("delete");
    try {
      clearFeedback();
      await orderApi.deleteComment(orderNumber, commentId, authToken);
      setComments(current => current.filter(comment => comment.id !== commentId));
      setPendingEmailCommentIds(current => current.filter(id => id !== commentId));
      setConfirmingDeleteCommentId(null);
      setMessage("Comment deleted.");
    } catch (nextError) {
      setCommentSubmitError(nextError instanceof Error ? nextError.message : "Unable to delete comment.");
    } finally {
      setPendingCommentChange(null);
    }
  };

  return (
    <details className="card mt-3" open={commentsOpen} onToggle={(event) => setCommentsOpen(event.currentTarget.open)}>
      <summary className="p-3 fw-bold">Comments</summary>
      <div className="d-grid px-3 pb-3">
        {!loaded && loading && <LoadingStatus>Loading comments...</LoadingStatus>}
        {loadError && <div className="small text-danger" role="alert">{loadError} <button className="btn btn-link btn-sm" type="button" onClick={() => void loadComments(comments[0]?.id)}>Retry</button></div>}
        {commentsOpen && (comments.length > 0 || hasEarlier) && (
        <div ref={commentList} className="order-comment-list position-relative overflow-y-auto" tabIndex={0} role="region">
          <div className="d-grid gap-2">
            {hasEarlier && <PendingButton className="btn btn-link btn-sm" type="button" pending={loading} onClick={() => void loadComments(comments[0]?.id)}>Load earlier comments</PendingButton>}
            {(linked ? [linked, ...comments] : comments).map((comment) => {
              const canChangeComment = comment.id === lastOwnCommentId;
              const isEditing = canChangeComment && editingCommentId === comment.id;
              const isConfirmingDelete = canChangeComment && confirmingDeleteCommentId === comment.id;

              return (
                <article key={comment.id} id={`comment-${comment.id}`} className={`card p-3 gap-2 ${comment.authorRole === "admin" ? "order-comment-admin" : ""}`}>
                  {comment === linked && <div className="small text-muted">Linked comment</div>}
                  <div className="d-flex justify-content-between">
                    <div className="mb-0 fw-bold">{comment.authorRole === "admin" ? "Kyra" : customerName}</div>
                    <div className="mb-0 small text-body-secondary">{new Date(comment.updatedAt).toLocaleString()}</div>
                  </div>
                  {isEditing ? (
                    <div className="d-grid gap-2">
                      <textarea className="form-control" value={editingBody} onChange={(event) => setEditingBody(event.target.value)} rows={4} />
                      <div className="d-flex flex-wrap gap-2 align-items-center">
                        <PendingButton className="btn btn-primary" type="button" pending={pendingCommentChange === "save"} disabled={pendingCommentChange !== null || isSubmittingComment} onClick={() => void handleCommentSave(comment.id)}>Save comment</PendingButton>
                        <button className="btn btn-outline-secondary" type="button" disabled={pendingCommentChange !== null} onClick={() => { setEditingCommentId(null); setEditingBody(""); }}>Cancel</button>
                      </div>
                    </div>
                  ) : <p className="mb-0 text-break">{comment.body}</p>}
                  {comment.emailError && <p className="mb-0 small text-danger">{comment.emailError}</p>}
                  {comment.id < 0 && <p className="mb-0 small text-body-secondary">Saving...</p>}
                  {isConfirmingDelete && (
                    <div className="d-flex flex-wrap gap-2 align-items-center">
                      <span className="small">Delete comment?</span>
                      <PendingButton className="btn btn-danger" type="button" pending={pendingCommentChange === "delete"} disabled={pendingCommentChange !== null || isSubmittingComment} onClick={() => void handleCommentDelete(comment.id)}>Delete</PendingButton>
                      <button className="btn btn-outline-secondary" type="button" disabled={pendingCommentChange !== null} onClick={() => setConfirmingDeleteCommentId(null)}>Cancel</button>
                    </div>
                  )}
                  {canChangeComment && !isEditing && !isConfirmingDelete && (
                    <div className="d-flex gap-2 align-items-center">
                      <button className="btn btn-outline-primary" type="button" aria-label="Edit comment" onClick={() => { setEditingCommentId(comment.id); setEditingBody(comment.body); }}>
                        <i className="fa-solid fa-pencil" aria-hidden="true" />
                      </button>
                      <button className="btn btn-outline-danger" type="button" aria-label="Delete comment" onClick={() => setConfirmingDeleteCommentId(comment.id)}>
                        <i className="fa-solid fa-trash-can" aria-hidden="true" />
                      </button>
                      {sentId === comment.id && <p className="mb-0 small text-body-secondary">Email has been sent.</p>}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
        )}
        {comments.length > 0 && <div className="mt-2"></div>}
        {loaded && <form className="d-grid" onSubmit={handleCommentSubmit}>
          <div className="position-relative">
            <textarea className="form-control" style={{ resize: "none", paddingRight: "35px" }} name="body" disabled={isSubmittingComment} placeholder="Add a comment" rows={2} />
            <PendingButton className="btn position-absolute top-50 end-0 translate-middle-y d-flex align-items-center p-0 lh-1 text-primary" type="submit" aria-label="Send comment" pending={isSubmittingComment} disabled={pendingCommentChange !== null}>
              <i className="fa-solid fa-circle-arrow-up fa-2x" aria-hidden="true" />
            </PendingButton>
          </div>
          {commentSubmitError && <p className="mt-1 mb-0 text-danger small" role="alert">{commentSubmitError}</p>}
          {message && <p className="mt-1 mb-0 text-success small" role="status">{message}</p>}
        </form>}
      </div>
    </details>
  );
});
