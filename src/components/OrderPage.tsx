import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import BootstrapModal from "bootstrap/js/dist/modal";
import { Order, orderApi } from "../api";

type OrderPageProps = {
  orderNumber: string;
  token: string;
};

function formatCurrency(cents: number | null) {
  if (cents === null) {
    return "Not quoted yet";
  }

  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

type QuoteDraftItem = {
  label: string;
  amount: string;
};

function timelineForOrder(orderKind: string) {
  return orderKind === "gallery" || orderKind === "gallery_inquiry"
    ? ["Inquiry", "Ordered", "Shipped", "Delivered"]
    : ["Submitted", "Payment", "In Progress", "Shipped", "Delivered"];
}

function timelineStatus(orderKind: string, status: string) {
  const legacy: Record<string, string> = { submitted: "Submitted", quoted: "Payment", accepted: "In Progress", in_progress: "In Progress", shipped: "Shipped", delivered: "Delivered" };
  status = legacy[status] ?? status;
  if (orderKind === "gallery" && status === "In Progress") return "Ordered";
  if (orderKind === "gallery" && status === "Payment") {
    return "Inquiry";
  }
  return status;
}

export default function OrderPage({ orderNumber, token }: OrderPageProps) {
  const [order, setOrder] = useState<Order | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [commentBody, setCommentBody] = useState("");
  const [commentSubmitError, setCommentSubmitError] = useState("");
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);
  const [pendingEmailCommentIds, setPendingEmailCommentIds] = useState<number[]>([]);
  const [editingCommentId, setEditingCommentId] = useState<number | null>(null);
  const [editingBody, setEditingBody] = useState("");
  const [quoteItems, setQuoteItems] = useState<QuoteDraftItem[]>([{ label: "", amount: "" }]);
  const dialog = useRef<HTMLDivElement>(null);
  const bootstrapModal = useRef<BootstrapModal | null>(null);
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [trackingLink, setTrackingLink] = useState("");
  const [isConfirmingReceived, setIsConfirmingReceived] = useState(false);
  const [reviewRating, setReviewRating] = useState("5");
  const [reviewBody, setReviewBody] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const authToken = token || undefined;

  const viewerIsAdmin = Boolean(order?.viewerIsAdmin);
  const isGalleryOrder = order?.orderKind === "gallery";
  const isGalleryInquiry = order?.orderKind === "gallery_inquiry";

  useEffect(() => {
    if (!viewerIsAdmin || !dialog.current) return;
    const element = dialog.current;
    const modal = new BootstrapModal(element);
    const preventHideWhileSaving = (event: Event) => { if (savingRef.current) event.preventDefault(); };
    element.addEventListener("hide.bs.modal", preventHideWhileSaving);
    bootstrapModal.current = modal;
    return () => {
      element.removeEventListener("hide.bs.modal", preventHideWhileSaving);
      modal.dispose();
      bootstrapModal.current = null;
    };
  }, [viewerIsAdmin]);

  const applyOrder = (nextOrder: Order) => {
    setOrder(nextOrder);
    setPendingEmailCommentIds((current) => current.filter((commentId) => {
      const comment = nextOrder.comments.find((entry) => entry.id === commentId);
      return Boolean(comment) && !comment?.emailSentAt && !comment?.emailError;
    }));

  };

  const clearFeedback = () => {
    setError("");
    setMessage("");
  };

  const reloadOrder = useCallback(async () => {
    applyOrder(await orderApi.get(orderNumber, authToken));
  }, [authToken, orderNumber]);

  useEffect(() => {
    async function loadOrder() {
      try {
        setIsLoading(true);
        clearFeedback();
        applyOrder(await orderApi.get(orderNumber, authToken));
      } catch (nextError) {
        setError(nextError instanceof Error ? nextError.message : "Unable to load order.");
      } finally {
        setIsLoading(false);
      }
    }

    void loadOrder();
  }, [authToken, orderNumber]);

  useEffect(() => {
    const checkoutSessionId = new URLSearchParams(window.location.search).get("checkout_session_id");
    if (!checkoutSessionId) {
      return;
    }
    const sessionId = checkoutSessionId;

    async function confirmPayment() {
      try {
        applyOrder(await orderApi.confirmCheckout(orderNumber, sessionId));
        setMessage("Payment confirmed.");
        window.history.replaceState({}, "", `/order/${orderNumber}`);
      } catch (nextError) {
        setError(nextError instanceof Error ? nextError.message : "Unable to confirm payment.");
      }
    }

    void confirmPayment();
  }, [orderNumber]);

  useEffect(() => {
    if (!order?.paymentPending) {
      return;
    }
    const timeoutId = window.setTimeout(() => {
      void reloadOrder();
    }, 3000);
    return () => window.clearTimeout(timeoutId);
  }, [order?.paymentPending, reloadOrder]);

  useEffect(() => {
    if (!pendingEmailCommentIds.length) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      void reloadOrder();
    }, 1500);

    return () => window.clearTimeout(timeoutId);
  }, [pendingEmailCommentIds, reloadOrder]);

  const ownRole = viewerIsAdmin ? "admin" : "customer";

  const editableCommentIds = new Set((order?.comments ?? []).filter((comment) => comment.authorRole === ownRole).map((comment) => comment.id));

  const handleCommentSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextBody = commentBody.trim();
    if (!nextBody || !order) {
      return;
    }
    const tempCommentId = -Date.now();
    const now = new Date().toISOString();
    const tempComment = {
      id: tempCommentId,
      authorRole: ownRole,
      body: nextBody,
      emailSentAt: null,
      emailError: null,
      createdAt: now,
      updatedAt: now,
    };

    try {
      clearFeedback();
      setCommentSubmitError("");
      setIsSubmittingComment(true);
      setOrder((current) => current ? { ...current, comments: [...current.comments, tempComment] } : current);
      setCommentBody("");
      const savedComment = await orderApi.createComment(orderNumber, nextBody, authToken);
      setOrder((current) => current ? {
        ...current,
        comments: current.comments.map((comment) => comment.id === tempCommentId ? savedComment : comment),
      } : current);
      setPendingEmailCommentIds((current) => [...current, savedComment.id]);
    } catch (nextError) {
      setOrder((current) => current ? {
        ...current,
        comments: current.comments.filter((comment) => comment.id !== tempCommentId),
      } : current);
      setCommentBody(nextBody);
      setCommentSubmitError(nextError instanceof Error ? nextError.message : "Unable to add comment.");
    } finally {
      setIsSubmittingComment(false);
    }
  };

  const handleCommentSave = async (commentId: number) => {
    try {
      clearFeedback();
      await orderApi.updateComment(orderNumber, commentId, editingBody, authToken);
      setEditingCommentId(null);
      setEditingBody("");
      await reloadOrder();
      setMessage("Comment updated.");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "Unable to update comment.");
    }
  };

  const handleCommentDelete = async (commentId: number) => {
    try {
      clearFeedback();
      await orderApi.deleteComment(orderNumber, commentId, authToken);
      await reloadOrder();
      setMessage("Comment deleted.");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "Unable to delete comment.");
    }
  };

  const handleCreateCheckout = async () => {
    try {
      clearFeedback();
      const response = isGalleryInquiry ? await orderApi.createGalleryInquiryCheckout(orderNumber) : await orderApi.createCheckout(orderNumber);
      window.location.href = response.url;
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "Unable to start checkout.");
    }
  };

  const handleQuote = async () => {
    try {
      clearFeedback();
      const items = quoteItems.map((item) => ({ label: item.label.trim(), amount: item.amount.trim() })).filter((item) => item.label || item.amount);
      if (!items.length || items.some((item) => !item.label || !item.amount)) {
        throw new Error("Each quote row needs a description and amount.");
      }
      const nextOrder = await orderApi.setQuote(token, orderNumber, items);
      savingRef.current = false;
      bootstrapModal.current?.hide();
      applyOrder(nextOrder);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "Unable to save quote.");
    }
  };

  const handleStatusUpdate = async (status: string) => {
    try {
      clearFeedback();
      const nextOrder = await orderApi.updateStatus(token, orderNumber, status, trackingLink);
      savingRef.current = false;
      bootstrapModal.current?.hide();
      applyOrder(nextOrder);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "Unable to update status.");
    }
  };

  const handleConfirmReceived = async () => {
    try {
      clearFeedback();
      const nextOrder = await orderApi.confirmReceived(orderNumber);
      applyOrder(nextOrder);
      setIsConfirmingReceived(false);
      setMessage("Receipt confirmed.");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "Unable to confirm receipt.");
    }
  };

  const handleReviewSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextBody = reviewBody.trim();
    if (!nextBody) {
      setReviewError("Review text is required.");
      return;
    }
    try {
      clearFeedback();
      setReviewError("");
      setIsSubmittingReview(true);
      const nextOrder = await orderApi.submitReview(orderNumber, Number(reviewRating), nextBody);
      applyOrder(nextOrder);
      setReviewBody("");
      setReviewRating("5");
      setMessage(nextOrder.review?.discountAwarded ? "Review submitted. Your 10% reward code is below." : "Review submitted.");
    } catch (nextError) {
      setReviewError(nextError instanceof Error ? nextError.message : "Unable to submit review.");
    } finally {
      setIsSubmittingReview(false);
    }
  };

  if (isLoading) {
    return <p className="text-muted">Loading order...</p>;
  }

  if (!order) {
    return <p className="text-danger">Order not found.</p>;
  }

  const gallery = isGalleryInquiry || isGalleryOrder;
  const steps = timelineForOrder(order.orderKind);
  const stage = timelineStatus(order.orderKind, order.status);
  const current = steps.indexOf(stage);
  const quoting = !gallery && stage === "Submitted";
  const shipping = stage === "Ordered" || stage === "In Progress";
  const paid = !order.paymentPending && current >= (gallery ? 1 : 2);
  const total = quoteItems.reduce((sum, item) => sum + Math.round(Number(item.amount) * 100), 0);
  const validQuote = total > 0 && quoteItems.every(item => item.label.trim() && /^\d+(\.\d{1,2})?$/.test(item.amount));
  const lastQuoteItem = quoteItems[quoteItems.length - 1];
  const canAddQuoteItem = Boolean(lastQuoteItem?.label.trim() && lastQuoteItem?.amount.trim());
  const canPay = !viewerIsAdmin && (stage === "Payment" || isGalleryInquiry) && !!order.quoteAmountCents;

  function openEditor() {
    clearFeedback();
    setTrackingLink("");
    setQuoteItems([{ label: "", amount: "" }]);
    bootstrapModal.current?.show();
  }

  return (
    <section className="order-wizard mx-auto d-grid gap-4">
      <ol className="order-steps">
        {steps.map((step, index) => <li key={step} className={index <= current ? "reached" : ""}>
          <span className="step-dot" />{step}
        </li>)}
      </ol>
      <h2 className="mb-0">{order.categoryName} for {order.customerName}</h2>
      {viewerIsAdmin && (quoting || shipping) && <div><button className="btn btn-primary" onClick={openEditor}>{quoting ? "Quote" : "Shipped"}</button></div>}
      {viewerIsAdmin && stage === "Shipped" && <div><button className="btn btn-primary" onClick={() => void handleStatusUpdate("Delivered")}>Delivered</button></div>}
      {order.trackingLink && <a href={order.trackingLink} target="_blank" rel="noreferrer">Track your shipment</a>}
      {order.quoteAmountCents !== null && <div className="position-relative">
        <details key={stage} open={stage === "Payment" || isGalleryInquiry}>
          <summary className="h3"><span>{formatCurrency(order.payableAmountCents ?? order.quoteAmountCents)}</span>
            {paid && <small className="badge border text-success ms-3 fs-6">Paid</small>}
            {canPay && <button className="btn btn-primary ms-3" onClick={event => { event.preventDefault(); void handleCreateCheckout(); }}>Pay Now</button>}
          </summary>
          {(order.quoteItems.length ? order.quoteItems : [{ id: 0, label: order.categoryName, amountCents: order.quoteAmountCents }]).map(item =>
            <div className="quote-line" key={item.id}><span>{item.label}</span><span>{formatCurrency(item.amountCents)}</span></div>)}
          {order.appliedReviewDiscountCents > 0 && <p>Review discount: -{formatCurrency(order.appliedReviewDiscountCents)}</p>}
        </details>
        {canPay && <p className="small text-body-secondary mb-0">{order.reviewDiscountAvailable ? "Your unused 10% review reward will be applied automatically in Stripe Checkout." : "Enter a 10% review reward code in Stripe Checkout when you have one."}</p>}
      </div>}
      {order.instructions && <p className="mb-0">{order.instructions}</p>}
      {order.paymentPending && <p>Payment is processing.</p>}
      <details><summary>Images</summary>
        {order.files.length ? order.files.map(file => <a key={file.id} href={file.fileUrl} target="_blank" rel="noreferrer" className="d-block my-2">
          <img src={file.fileUrl} alt={file.fileName} className="img-fluid" style={{ maxHeight: "70vh" }} /></a>) : <p>No images attached.</p>}
      </details>
      {viewerIsAdmin && <div className="modal fade order-modal" ref={dialog} tabIndex={-1} aria-labelledby="orderEditorLabel" aria-hidden="true">
        <div className="modal-dialog modal-dialog-centered modal-dialog-scrollable" style={{ maxWidth: "28rem" }}>
        <form className="modal-content" onSubmit={async event => {
          event.preventDefault();
          savingRef.current = true;
          setSaving(true);
          try { await (quoting ? handleQuote() : handleStatusUpdate("Shipped")); } finally { savingRef.current = false; setSaving(false); }
        }}>
          <div className="modal-header">
            <h2 className="modal-title fs-5" id="orderEditorLabel">{quoting ? "Quote" : "Shipping"}</h2>
            <button className="btn-close" type="button" aria-label="Close" disabled={saving} onClick={() => bootstrapModal.current?.hide()} />
          </div>
          <div className="modal-body d-grid gap-3">
          {quoting ? <>
            {quoteItems.map((item, index) => <div key={index} className="input-group">
              <input className="form-control" placeholder="Item" required maxLength={255} value={item.label} onChange={e => setQuoteItems(quoteItems.map((row,i) => i === index ? {...row,label:e.target.value} : row))}/>
              <span className="input-group-text">$</span>
              <input className="form-control" type="number" min="0" step=".01" required placeholder="0" value={item.amount} onChange={e => setQuoteItems(quoteItems.map((row,i) => i === index ? {...row,amount:e.target.value} : row))}/>
            </div>)}
            <button className="btn btn-outline-secondary" type="button" disabled={!canAddQuoteItem} onClick={() => setQuoteItems(items => [...items,{label:"",amount:""}])}>+</button>
          </> : <label>Tracking Link<input required className="form-control" type="url" pattern="https?://.+" value={trackingLink} onChange={e => setTrackingLink(e.target.value)} /></label>}
          {error && <p className="text-danger">{error}</p>}
          </div>
          <div className="modal-footer">
          <button className="btn btn-outline-secondary" type="button" disabled={saving} onClick={() => bootstrapModal.current?.hide()}>Cancel</button>
          <button className="btn btn-primary" disabled={saving || (quoting ? !validQuote : !trackingLink.trim())}>{quoting ? "Quote " + formatCurrency(total) : "Shipped"}</button>
          </div>
        </form>
        </div>
      </div>}
      {(!isGalleryOrder || !order.paymentPending) && <details open={window.location.hash.startsWith("#comment-")}><summary>Comments</summary><div className="d-grid gap-3 mt-3">
        {order.comments.map((comment) => (
          <article key={comment.id} id={`comment-${comment.id}`} style={{ display: "grid", gap: 8, padding: 12, border: "1px solid var(--line)", borderRadius: 8, background: comment.authorRole === "admin" ? "var(--bg-navbar)" : "var(--bg-panel)" }}>
            <p style={{ margin: 0, fontWeight: 700 }}>{comment.authorRole === "admin" ? "Admin" : "Customer"} comment</p>
            <p style={{ margin: 0, color: "var(--muted)", fontSize: "0.85rem" }}>{new Date(comment.updatedAt).toLocaleString()}</p>
            {editingCommentId === comment.id ? (
              <div style={{ display: "grid", gap: 8 }}>
                <textarea value={editingBody} onChange={(event) => setEditingBody(event.target.value)} rows={4} style={{ width: "100%", padding: 14, border: "1px solid rgba(63, 95, 72, 0.28)", borderRadius: 8, background: "rgba(255, 253, 248, 0.94)", color: "var(--text-dark)", fontSize: "1rem", resize: "vertical" }} />
                <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
                  <button type="button" onClick={() => void handleCommentSave(comment.id)} style={{ border: "1px solid var(--leaf-800)", borderRadius: 8, padding: "10px 12px", background: "var(--leaf-800)", color: "var(--text-light)", fontWeight: 800 }}>Save comment</button>
                  <button type="button" onClick={() => { setEditingCommentId(null); setEditingBody(""); }} style={{ border: "1px solid rgba(63, 95, 72, 0.34)", borderRadius: 8, padding: "10px 12px", background: "rgba(255, 253, 248, 0.82)", color: "var(--text-dark)", fontWeight: 800 }}>Cancel</button>
                </div>
              </div>
            ) : <p style={{ margin: 0, color: "var(--muted)", lineHeight: 1.5 }}>{comment.body}</p>}
            {"emailError" in comment && comment.emailError ? <p style={{ margin: 0, color: "var(--danger)", fontSize: "0.85rem" }}>{comment.emailError}</p> : null}
            {"emailSentAt" in comment && comment.emailSentAt ? <p style={{ margin: 0, color: "var(--muted)", fontSize: "0.85rem" }}>Email has been sent.</p> : null}
            {comment.id < 0 ? <p style={{ margin: 0, color: "var(--muted)", fontSize: "0.85rem" }}>Saving...</p> : null}
            {comment.id > 0 && editableCommentIds.has(comment.id) && editingCommentId !== comment.id ? (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
                <button type="button" onClick={() => { setEditingCommentId(comment.id); setEditingBody(comment.body); }} style={{ border: "1px solid rgba(63, 95, 72, 0.34)", borderRadius: 8, padding: "10px 12px", background: "rgba(255, 253, 248, 0.82)", color: "var(--text-dark)", fontWeight: 800 }}>Edit</button>
                <button type="button" onClick={() => void handleCommentDelete(comment.id)} style={{ border: "1px solid rgba(63, 95, 72, 0.34)", borderRadius: 8, padding: "10px 12px", background: "rgba(255, 253, 248, 0.82)", color: "var(--danger)", fontWeight: 800 }}>Delete</button>
              </div>
            ) : null}
          </article>
        ))}
        <form onSubmit={handleCommentSubmit} style={{ display: "grid", gap: 12 }}>
          <textarea value={commentBody} onChange={(event) => setCommentBody(event.target.value)} placeholder={viewerIsAdmin ? "Add an admin comment" : "Add a customer comment"} rows={4} style={{ width: "100%", padding: 14, border: "1px solid rgba(63, 95, 72, 0.28)", borderRadius: 8, background: "rgba(255, 253, 248, 0.94)", color: "var(--text-dark)", fontSize: "1rem", resize: "vertical" }} />
          {commentSubmitError ? <p style={{ margin: 0, color: "var(--danger)", fontSize: "0.9rem" }}>{commentSubmitError}</p> : null}
          <button type="submit" disabled={isSubmittingComment} style={{ border: "1px solid var(--leaf-800)", borderRadius: 8, padding: "14px 16px", background: "var(--leaf-800)", color: "var(--text-light)", fontWeight: 800, boxShadow: "0 12px 28px rgba(31, 51, 40, 0.18)" }}>{isSubmittingComment ? "Posting..." : "Add comment"}</button>
        </form>
      </div></details>}

      {!viewerIsAdmin && !isGalleryInquiry && (order.status === "Delivered" || order.status === "delivered") ? (
        <section style={{ display: "grid", gap: 12, padding: 16, border: "1px solid var(--line)", borderRadius: 8, background: "var(--bg-panel)", boxShadow: "0 10px 30px rgba(31, 51, 40, 0.08)" }}>
          <p style={{ margin: 0, color: "var(--text-dark)", fontFamily: "var(--serif)", fontWeight: 700 }}>Leave a review</p>
          {order.review ? (
            <article style={{ display: "grid", gap: 8, padding: 12, border: "1px solid var(--line)", borderRadius: 8, background: "var(--bg-panel)" }}>
              <p style={{ margin: 0, fontWeight: 700 }}>{"★".repeat(order.review.rating)}{"☆".repeat(5 - order.review.rating)}</p>
              <p style={{ margin: 0, color: "var(--muted)", lineHeight: 1.5 }}>{order.review.body}</p>
              {order.review.discountAwarded && order.review.discountCode ? <p style={{ margin: 0, color: "var(--success)", fontSize: "0.9rem" }}>Your 10% reward code: <strong>{order.review.discountCode}</strong>. Enter it in Stripe Checkout.</p> : null}
            </article>
          ) : order.canLeaveReview ? (
            <form onSubmit={handleReviewSubmit} style={{ display: "grid", gap: 12 }}>
              <p style={{ margin: 0, color: "var(--muted)" }}>
                {order.reviewDiscountEligible ? "Leave a review to earn 10% off your next purchase." : "Leave a review about this order."}
              </p>
              <label style={{ display: "grid", gap: 6 }}>
                <span style={{ color: "var(--muted)" }}>Stars</span>
                <select value={reviewRating} onChange={(event) => setReviewRating(event.target.value)} style={{ width: "100%", padding: 14, border: "1px solid rgba(63, 95, 72, 0.28)", borderRadius: 8, background: "rgba(255, 253, 248, 0.94)", color: "var(--text-dark)", fontSize: "1rem" }}>
                  <option value="5">5 stars</option>
                  <option value="4">4 stars</option>
                  <option value="3">3 stars</option>
                  <option value="2">2 stars</option>
                  <option value="1">1 star</option>
                </select>
              </label>
              <textarea value={reviewBody} onChange={(event) => setReviewBody(event.target.value)} placeholder="Write your review" rows={4} style={{ width: "100%", padding: 14, border: "1px solid rgba(63, 95, 72, 0.28)", borderRadius: 8, background: "rgba(255, 253, 248, 0.94)", color: "var(--text-dark)", fontSize: "1rem", resize: "vertical" }} />
              {reviewError ? <p style={{ margin: 0, color: "var(--danger)", fontSize: "0.9rem" }}>{reviewError}</p> : null}
              <button type="submit" disabled={isSubmittingReview} style={{ border: "1px solid var(--leaf-800)", borderRadius: 8, padding: "14px 16px", background: "var(--leaf-800)", color: "var(--text-light)", fontWeight: 800, boxShadow: "0 12px 28px rgba(31, 51, 40, 0.18)" }}>{isSubmittingReview ? "Submitting..." : "Submit review"}</button>
            </form>
          ) : null}
        </section>
      ) : null}

      {!viewerIsAdmin && !isGalleryInquiry && (order.status === "Delivered" || order.status === "delivered") && !order.customerConfirmedAt ? (
        <div className="card p-3 d-grid gap-3">
          <p className="fw-bold mb-0">Did you receive this order?</p>
          {isConfirmingReceived ? (
            <div className="d-flex flex-wrap gap-2">
              <button className="btn btn-primary" type="button" onClick={() => void handleConfirmReceived()}>Yes, confirm</button>
              <button className="btn btn-outline-secondary" type="button" onClick={() => setIsConfirmingReceived(false)}>No</button>
            </div>
          ) : (
            <button className="btn btn-primary" type="button" onClick={() => setIsConfirmingReceived(true)}>Confirm received</button>
          )}
        </div>
      ) : null}

      {error ? <p style={{ margin: 0, color: "var(--danger)" }}>{error}</p> : null}
      {message ? <p style={{ margin: 0, color: "var(--success)" }}>{message}</p> : null}
    </section>
  );
}
