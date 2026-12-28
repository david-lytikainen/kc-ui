import { ChangeEvent, FormEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { commentPageSize, Order, orderApi, OrderComment, OrderFile } from "../api";
import LoadingStatus from "./LoadingStatus";

type OrderPageProps = {
  orderNumber: string;
  token: string;
  onBackToAdmin: () => void;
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

const reviewRatings = [1, 2, 3, 4, 5];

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

export default function OrderPage({ orderNumber, token, onBackToAdmin }: OrderPageProps) {
  const [order, setOrder] = useState<Order | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [quoteItems, setQuoteItems] = useState<QuoteDraftItem[]>([{ label: "", amount: "" }]);
  const editorDialog = useRef<HTMLDialogElement>(null);
  const imageDialog = useRef<HTMLDialogElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const [selectedImage, setSelectedImage] = useState<OrderFile | null>(null);
  const [renewedUrls, setRenewedUrls] = useState<Record<string, string>>({});
  const [addedImages, setAddedImages] = useState<OrderFile[]>([]);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [imageFeedback, setImageFeedback] = useState<{ text: string; isError: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const [isStartingCheckout, setIsStartingCheckout] = useState(false);
  const [trackingLink, setTrackingLink] = useState("");
  const [isConfirmingDelivered, setIsConfirmingDelivered] = useState(false);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewBody, setReviewBody] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [isSubmittingReview, setIsSubmittingReview] = useState(false);
  const authToken = token || undefined;

  const viewerIsAdmin = Boolean(order?.viewerIsAdmin);
  const isGalleryOrder = order?.orderKind === "gallery";
  const isGalleryInquiry = order?.orderKind === "gallery_inquiry";

  const purchasedByAnotherBuyer = isGalleryInquiry && order?.purchasedByAnotherBuyer;

  const showComments = !isLoading && !!order && (!isGalleryOrder || !order.paymentPending);

  const [comments, setComments] = useState<OrderComment[]>([]);
  const [linked, setLinked] = useState<OrderComment>();
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [hasEarlier, setHasEarlier] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [commentMessage, setCommentMessage] = useState("");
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
    if (showComments && commentsOpen && !loaded) void loadComments();
  }, [showComments, commentsOpen, loaded, loadComments]);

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
    if (!showComments || !commentsOpen || !list) return;

    const linkedComment = hasScrolledComments.current ? null : document.getElementById(window.location.hash.slice(1));
    list.scrollTop = linkedComment && list.contains(linkedComment) ? linkedComment.offsetTop : list.scrollHeight;
    if (linkedComment && list.contains(linkedComment)) list.scrollIntoView({ block: "nearest" });
    hasScrolledComments.current = true;
  }, [showComments, commentsOpen, lastCommentId, editingCommentId, confirmingDeleteCommentId]);


  const clearCommentFeedback = () => {
    setCommentMessage("");
    setCommentSubmitError("");
  };

  const handleCommentSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem("body") as HTMLTextAreaElement;
    const nextBody = input.value.trim();
    if (!nextBody || isSubmittingComment || pendingCommentChange) return;
    const id = -Date.now();
    const now = new Date().toISOString();
    clearCommentFeedback();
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
      clearCommentFeedback();
      const saved = await orderApi.updateComment(orderNumber, commentId, editingBody, authToken);
      setComments(current => current.map(comment => comment.id === commentId ? saved : comment));
      setEditingCommentId(null);
      setCommentMessage("Comment updated.");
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
      clearCommentFeedback();
      await orderApi.deleteComment(orderNumber, commentId, authToken);
      setComments(current => current.filter(comment => comment.id !== commentId));
      setPendingEmailCommentIds(current => current.filter(id => id !== commentId));
      setConfirmingDeleteCommentId(null);
      setCommentMessage("Comment deleted.");
    } catch (nextError) {
      setCommentSubmitError(nextError instanceof Error ? nextError.message : "Unable to delete comment.");
    } finally {
      setPendingCommentChange(null);
    }
  };

  const clearFeedback = () => {
    setError("");
    setMessage("");
  };

  const reloadOrder = useCallback(async () => {
    const next = await orderApi.get(orderNumber, authToken);
    setOrder(next);
    return next;
  }, [authToken, orderNumber]);

  useEffect(() => {
    if (!isGalleryInquiry || purchasedByAnotherBuyer) return;
    // Recheck when returning to a tab left open while another buyer checked out.
    const onReturn = () => {
      if (document.visibilityState === "visible") void reloadOrder().catch(() => undefined);
    };
    document.addEventListener("visibilitychange", onReturn);
    return () => document.removeEventListener("visibilitychange", onReturn);
  }, [isGalleryInquiry, purchasedByAnotherBuyer, reloadOrder]);

  useEffect(() => {
    let isActive = true;

    async function loadOrder() {
      const checkoutSessionId = new URLSearchParams(window.location.search).get("checkout_session_id");
      try {
        setIsLoading(true);
        clearFeedback();
        if (checkoutSessionId) {
          const confirmed = await orderApi.confirmCheckout(orderNumber, checkoutSessionId).catch((nextError) => {
            if (isActive) setError(nextError instanceof Error ? nextError.message : "Unable to confirm payment.");
            return null;
          });
          if (!isActive) return;
          if (confirmed) {
            window.history.replaceState({}, "", `/order/${confirmed.orderNumber}${window.location.hash}`);
            setOrder(confirmed);
            setMessage("Payment confirmed.");
            if (!authToken) return;
          }
        }
        const nextOrder = await orderApi.get(orderNumber, authToken);
        if (isActive) setOrder(nextOrder);
      } catch (nextError) {
        if (isActive && !checkoutSessionId) {
          setError(nextError instanceof Error ? nextError.message : "Unable to load order.");
        }
      } finally {
        if (isActive) setIsLoading(false);
      }
    }

    void loadOrder();
    return () => {
      isActive = false;
    };
  }, [authToken, orderNumber]);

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
    if (!imageFeedback || imageFeedback.isError) return;
    const timeoutId = window.setTimeout(() => setImageFeedback(null), 3000);
    return () => window.clearTimeout(timeoutId);
  }, [imageFeedback]);

  const handleCreateCheckout = async () => {
    if (isStartingCheckout || purchasedByAnotherBuyer) return;
    setIsStartingCheckout(true);
    try {
      clearFeedback();
      const response = isGalleryInquiry ? await orderApi.createGalleryInquiryCheckout(orderNumber) : await orderApi.createCheckout(orderNumber);
      window.location.href = response.url;
    } catch (nextError) {
      if (isGalleryInquiry) {
        const latest = await reloadOrder().catch(() => null);
        if (latest?.purchasedByAnotherBuyer || latest?.orderKind === "gallery") return;
      }
      setError(nextError instanceof Error ? nextError.message : "Unable to start checkout.");
    } finally {
      setIsStartingCheckout(false);
    }
  };

  const handleQuote = async () => {
    try {
      clearFeedback();
      const items = quoteItems.map((item) => ({ label: item.label.trim(), amount: item.amount.trim() })).filter((item) => item.label || item.amount);
      const nextOrder = await orderApi.setQuote(token, orderNumber, items);
      editorDialog.current?.close();
      setOrder(current => current && { ...current, ...nextOrder });
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "Unable to save quote.");
    }
  };

  const handleStatusUpdate = async (status: string) => {
    try {
      clearFeedback();
      const nextOrder = await orderApi.updateStatus(token, orderNumber, status, trackingLink);
      editorDialog.current?.close();
      setOrder(current => current && { ...current, ...nextOrder });
      if (status === "Delivered") setIsConfirmingDelivered(false);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "Unable to update status.");
    }
  };

  const handleMarkDelivered = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await handleStatusUpdate("Delivered");
    } finally {
      setSaving(false);
    }
  };

  const handleReviewSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmittingReview) return;
    const nextBody = reviewBody.trim();
    if (!nextBody) {
      setReviewError("Review text is required.");
      return;
    }
    try {
      clearFeedback();
      setReviewError("");
      setIsSubmittingReview(true);
      const review = await orderApi.submitReview(orderNumber, reviewRating, nextBody);
      setOrder(current => current && { ...current, review, canLeaveReview: false, reviewDiscountEligible: false });
      setReviewBody("");
      setReviewRating(5);
      setMessage(review.discountAwarded ? "Review submitted. Your 10% reward code is below." : "Review submitted.");
    } catch (nextError) {
      setReviewError(nextError instanceof Error ? nextError.message : "Unable to submit review.");
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const handleImageUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file || isUploadingImage) return;
    setIsUploadingImage(true);
    setImageFeedback(null);
    try {
      const image = await orderApi.addImage(orderNumber, file);
      setAddedImages((current) => [...current, image]);
      setImageFeedback({ text: "Image added", isError: false });
    } catch (nextError) {
      setImageFeedback({ text: nextError instanceof Error ? nextError.message : "Unable to upload the image.", isError: true });
    } finally {
      setIsUploadingImage(false);
    }
  };

  if (isLoading) {
    return <p className="text-muted"><LoadingStatus>Loading order...</LoadingStatus></p>;
  }

  if (!order) {
    if (error) {
      return <p className="text-danger">{error}</p>;
    }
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
  const canPay = !viewerIsAdmin && !purchasedByAnotherBuyer && (stage === "Payment" || isGalleryInquiry) && !!order.quoteAmountCents;
  const soldBadge = purchasedByAnotherBuyer && <small className="badge border text-danger fs-6 text-wrap">Purchased by another buyer</small>;
  async function renewImage({ id, fileUrl }: OrderFile) {
    if (renewedUrls[fileUrl]) return;
    const image = await orderApi.getImage(orderNumber, id).catch(() => undefined);
    if (image?.fileUrl) setRenewedUrls(current => ({ ...current, [fileUrl]: image.fileUrl }));
  }

  const submittedReview = order.review;
  const shippingAddress = [order.shippingName, order.shippingLine1, order.shippingLine2, order.shippingCity,
    [order.shippingState, order.shippingPostalCode].filter(Boolean).join(" "), order.shippingCountry].filter(Boolean).join(", ");
  const orderImages = [...order.files, ...addedImages.filter((image) => !order.files.some((file) => file.id === image.id))];

  function openEditor() {
    clearFeedback();
    setTrackingLink("");
    setQuoteItems([{ label: "", amount: "" }]);
    editorDialog.current?.showModal();
  }

  function openImage(file: OrderFile) {
    setSelectedImage(file);
    imageDialog.current?.showModal();
  }

  function moveImage(direction: -1 | 1) {
    if (!selectedImage || !orderImages.length) return;
    const currentIndex = orderImages.findIndex(file => file.id === selectedImage.id);
    const nextIndex = (currentIndex + direction + orderImages.length) % orderImages.length;
    setSelectedImage(orderImages[nextIndex]);
  }

  return (
    <section className="order-wizard mx-auto d-grid">
      {viewerIsAdmin && (
      <button className="btn btn-outline-secondary me-auto mb-4" type="button" onClick={onBackToAdmin}>
        <i className="fa-solid fa-arrow-left" aria-hidden="true" /> All Orders
      </button>
      )}
      

      <ol className="order-steps mt-3">
        {steps.map((step, index) => <li key={step} className={index <= current ? "reached" : ""}>
          <span className="step-dot" />{step}
        </li>)}
      </ol>


      <h2 className="mb-0 mt-5">{order.categoryName} for {order.customerName}</h2>
      <div className="text-muted small">Order {order.orderNumber}</div>
      <div className="text-muted small mb-3">
        <div>{order.customerEmail}{order.customerPhone && ` • ${order.customerPhone}`}</div>
        {viewerIsAdmin && shippingAddress && <div>Ship to: {shippingAddress}</div>}
      </div>


      
      {viewerIsAdmin && submittedReview && (
      <section className="card p-3 my-3">
        <div className="d-flex align-items-end justify-content-between">
          <h3 className="fs-6 fw-bold mb-0">Customer review</h3>
          <div className="text-muted small mt-1">{new Date(submittedReview.createdAt).toLocaleString()}</div>
        </div>
          <div className="d-flex gap-1 text-primary mt-3" role="img">
            {reviewRatings.map((rating) => <i key={rating} className={`${rating <= submittedReview.rating ? "fa-solid" : "fa-regular"} fa-star`} aria-hidden="true" />)}
          </div>
        <p className="mb-0 text-break mt-2">{submittedReview.body}</p>
      </section>
      )}


      {!viewerIsAdmin && !isGalleryInquiry && (order.status === "Delivered" || order.status === "delivered") ? (
      <section className="card p-3 my-3">
        <h3 className="fs-6 fw-bold mb-0" id="order-review-heading">Leave a review</h3>
        {submittedReview ? (
        <article className="card p-3 d-grid gap-2 mt-3">
          <div className="d-flex gap-1 text-primary" role="img">
            {reviewRatings.map((rating) => (
            <i key={rating} className={`${rating <= submittedReview.rating ? "fa-solid" : "fa-regular"} fa-star`} aria-hidden="true" />
            ))}
          </div>
          <p className="mb-0 text-break">{submittedReview.body}</p>
          {submittedReview.discountAwarded && submittedReview.discountCode && (
            <p className="mb-0 small text-success">Your 10% reward code: <strong>{submittedReview.discountCode}</strong>.<br></br>Enter it next time you purchase from Kyra's Creations!</p>
          )}
        </article>
        ) : order.canLeaveReview ? (
        <form onSubmit={handleReviewSubmit} className="">
          <div className="text-muted small mt-1">
            {order.reviewDiscountEligible ? "Earn 10% off your next purchase!" : ""}
          </div>
          <fieldset className="review-rating mt-2" disabled={isSubmittingReview}>
            <div className="d-flex justify-content-center">
              {reviewRatings.map((rating) => (
              <div key={rating}>
                <input className="btn-check" type="radio" name="review-rating" id={`review-rating-${rating}`} value={rating} checked={reviewRating === rating} onChange={() => setReviewRating(rating)}/>
                <label className="btn border-0 fs-4 px-2 py-1 text-primary" htmlFor={`review-rating-${rating}`}>
                  <i className={`${rating <= reviewRating ? "fa-solid" : "fa-regular"} fa-star`} />
                  <span className="visually-hidden">{rating} {rating === 1 ? "star" : "stars"}</span>
                </label>
              </div>
              ))}
            </div>
          </fieldset>
          <textarea className="form-control" style={{ resize: "none" }} value={reviewBody} onChange={(event) => setReviewBody(event.target.value)} placeholder="Write your review" rows={2} />
          <button className="btn btn-primary w-100 mt-1" type="submit" disabled={isSubmittingReview} aria-busy={isSubmittingReview || undefined}>
            <span className="position-relative">
              <span className={isSubmittingReview ? "opacity-0" : undefined}>Submit review</span>
              {isSubmittingReview && <span className="position-absolute top-50 start-50 translate-middle d-flex" aria-hidden="true"><span className="spinner-border spinner-border-sm" /></span>}
            </span>
          </button>
          {reviewError && <p className="mb-0 small text-danger" role="alert">{reviewError}</p>}
        </form>
        ) : null}
      </section>
      ) : null}



      {!viewerIsAdmin && quoting && <p className="small my-2">Kyra will email you a quote. You can add photos or questions here!</p>}
      {!viewerIsAdmin && isGalleryInquiry && !purchasedByAnotherBuyer && <p className="small my-2">Kyra has been notified. You can wait for a reply or Buy Now at any time!</p>}
      {viewerIsAdmin && (quoting || shipping) &&
      <div className={`${shipping ? 'my-3' : ''}`}>
        <button className="btn btn-primary w-100" disabled={saving} onClick={openEditor}>{quoting ? "Quote" : "Mark as Shipped"}</button>
      </div>
      }


      {viewerIsAdmin && stage === "Shipped" && (
      <div className="my-3">
        {isConfirmingDelivered ? (
        <div className="d-flex flex-wrap gap-2 align-items-center">
          <span className="small">Mark delivered?</span>
          <button className="btn btn-primary" type="button" onClick={() => void handleMarkDelivered()} disabled={saving} aria-busy={saving || undefined}>
            <span className="position-relative">
              <span className={saving ? "opacity-0" : undefined}>Mark as Delivered</span>
              {saving && <span className="position-absolute top-50 start-50 translate-middle d-flex" aria-hidden="true"><span className="spinner-border spinner-border-sm" /></span>}
            </span>
          </button>
          <button className="btn btn-outline-secondary" type="button" disabled={saving} onClick={() => setIsConfirmingDelivered(false)}>Cancel</button>
        </div>
        ) : 
        <button className="btn btn-primary w-100" type="button" onClick={() => setIsConfirmingDelivered(true)}>Mark as Delivered</button>
        }
      </div>
      )}


      {order.trackingLink && 
      <a className="my-3" href={order.trackingLink} target="_blank" rel="noreferrer">Track your shipment</a>
      }
      

      {order.quoteAmountCents === null && soldBadge}
      {order.quoteAmountCents !== null &&
      <div className="my-3">
        <details key={stage} open={stage === "Payment" || isGalleryInquiry}>
          <summary className="h3">
            <div className="d-inline-flex align-items-center gap-3 mw-100">
              <span>{formatCurrency(order.payableAmountCents ?? order.quoteAmountCents)}</span>
              {soldBadge}
              {paid &&
              <small className="badge border text-success fs-6">Paid</small>
              }
              {canPay && 
              <button className="btn btn-primary text-nowrap" type="button" onClick={event => { event.preventDefault(); void handleCreateCheckout(); }} disabled={isStartingCheckout} aria-busy={isStartingCheckout || undefined}>
                <span className="position-relative">
                  <span className={isStartingCheckout ? "opacity-0" : undefined}>{isGalleryInquiry ? "Buy Now" : "Pay Now"}</span>
                  {isStartingCheckout && <span className="position-absolute top-50 start-50 translate-middle d-flex" aria-hidden="true"><span className="spinner-border spinner-border-sm" /></span>}
                </span>
              </button>
              }
            </div>
          </summary>
          {(order.quoteItems.length ? order.quoteItems : [{ id: 0, label: order.categoryName, amountCents: order.quoteAmountCents }]).map(item =>
          <div className="quote-line" key={item.id}><span>{item.label}</span><span>{formatCurrency(item.amountCents)}</span></div>)}
          {order.appliedReviewDiscountCents > 0 && <p>Review discount: -{formatCurrency(order.appliedReviewDiscountCents)}</p>}
        </details>
        {canPay && order.reviewDiscountAvailable && <p className="small text-body-secondary mb-0">Stripe Checkout will apply your 10% review reward if it’s still valid.</p>}
      </div>}



      {(order.orderKind !== "gallery_inquiry" && order.orderKind !== "gallery") &&
      <details className="card mt-3 p-3" open={!order.quoteAmountCents}>
        <summary className="fw-bold">Customer Instructions</summary>
        <div className="mt-2">
          {order.medium && <div className="text-muted">Medium: {order.medium}</div>}
          <div className="text-muted">Size: {order.size}</div>
          {order.instructions && <p className="mb-0">{order.instructions}</p>}
          {order.paymentPending && <p><LoadingStatus>Payment is processing.</LoadingStatus></p>}
        </div>
      </details>
      }
      


      <details className="card mt-3">
        <summary className="p-3 fw-bold">
          Images
          {imageFeedback && <span className={`ms-2 small fw-normal ${imageFeedback.isError ? "text-danger" : "text-success"}`} role={imageFeedback.isError ? "alert" : "status"}>{imageFeedback.text}</span>}
        </summary>
        <div className="px-3 pb-3">
          {!orderImages.length && <p className="mb-2">No images attached.</p>}
          <div className="d-flex gap-2 overflow-auto" aria-label="Order images">
            {orderImages.map(file => 
            <button className="order-image-thumbnail p-0 flex-shrink-0 border rounded bg-white overflow-hidden" key={file.id} type="button" onClick={() => openImage(file)} aria-label={`View ${file.fileName}`}>
              <img className="d-block w-100 h-100 object-fit-cover" src={renewedUrls[file.fileUrl] ?? file.fileUrl} alt={file.fileName} loading="lazy" onError={() => renewImage(file)} />
            </button>)
            }
            {(order.orderKind !== "gallery_inquiry" && order.orderKind !== "gallery") &&
            <button className="order-image-thumbnail btn p-0 flex-shrink-0 border rounded bg-body-tertiary text-body-secondary" type="button" onClick={() => imageInput.current?.click()} aria-label="Add image" disabled={isUploadingImage} aria-busy={isUploadingImage || undefined}>
              <span className="position-relative">
                <span className={isUploadingImage ? "opacity-0" : undefined}><i className="fa-solid fa-plus fa-lg" aria-hidden="true" /></span>
                {isUploadingImage && <span className="position-absolute top-50 start-50 translate-middle d-flex" aria-hidden="true"><span className="spinner-border spinner-border-sm" /></span>}
              </span>
            </button>
            }
          </div>
          <input className="d-none" ref={imageInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" onChange={handleImageUpload} />
        </div>
      </details>
      <dialog className="image-viewer-dialog position-fixed w-100 m-0 border-0 text-white" ref={imageDialog} aria-label={selectedImage?.fileName ?? "Order image"} onClick={event => { if (event.target === event.currentTarget) imageDialog.current?.close(); }}>
        <button type="button" className="image-viewer-close" aria-label="Close" title="Close" onClick={() => imageDialog.current?.close()}><i className="fa-solid fa-xmark" aria-hidden="true" /></button>
        {selectedImage && orderImages.length > 1 && <>
          <button type="button" className="image-viewer-arrow image-viewer-previous" aria-label="Previous" title="Previous" onClick={() => moveImage(-1)}><i className="fa-solid fa-chevron-left" aria-hidden="true" /></button>
          <button type="button" className="image-viewer-arrow image-viewer-next" aria-label="Next" title="Next" onClick={() => moveImage(1)}><i className="fa-solid fa-chevron-right" aria-hidden="true" /></button>
        </>}
        {selectedImage && <img className="d-block w-100 h-100 object-fit-contain" src={renewedUrls[selectedImage.fileUrl] ?? selectedImage.fileUrl} alt={selectedImage.fileName} onError={() => renewImage(selectedImage)} />}
      </dialog>



      {viewerIsAdmin && (
        <dialog className="order-modal p-0 border rounded-3 shadow" ref={editorDialog} aria-labelledby="orderEditorLabel" onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}>
          <form className="d-grid" onSubmit={async (event) => {
            event.preventDefault();
            if (saving) return;
            setSaving(true);
            try {
              await (quoting ? handleQuote() : handleStatusUpdate("Shipped"));
            } finally {
              setSaving(false);
            }
          }}>
            <div className="d-flex align-items-center justify-content-between gap-3 p-3 border-bottom">
              <h2 className="mb-0 fs-5" id="orderEditorLabel">{quoting ? "Quote" : "Shipping"}</h2>
              <button className="btn-close" type="button" aria-label="Close" onClick={() => editorDialog.current?.close()} />
            </div>
            <div className="d-grid p-3 overflow-y-auto">
              {quoting ? 
                <>
                  <div className="mb-2">
                    Itemize your quote. Click + Add to add a new item
                  </div>
                  {quoteItems.map((item, index) => (
                  <div key={index} className="quote-item-row d-grid mt-1">
                    <input className="form-control" placeholder="Item" required maxLength={255} value={item.label} onChange={e => setQuoteItems(quoteItems.map((row,i) => i === index ? {...row,label:e.target.value} : row))} />
                    <div className="input-group">
                      <span className="input-group-text" aria-hidden="true">$</span>
                      <input className="form-control" aria-label="Amount in dollars" type="number" min="0" step=".01" required placeholder="0" value={item.amount} onChange={e => setQuoteItems(quoteItems.map((row,i) => i === index ? {...row,amount:e.target.value} : row))} />
                    </div>
                  </div>
                  ))}
                  <button className="btn btn-outline-secondary mt-1 py-1" type="button" disabled={!canAddQuoteItem} onClick={() => setQuoteItems(items => [...items,{label:"",amount:""}])}>+ Add</button>
                </> : 
                <label>Tracking Link<input required className="form-control" type="url" pattern="https?://.+" value={trackingLink} onChange={e => setTrackingLink(e.target.value)} /></label>}
              {error && <p className="mb-0 text-danger">{error}</p>}
            </div>
            <div className="d-flex justify-content-center px-3 my-3">
              <button className="btn btn-primary w-100" type="submit" disabled={(quoting ? !validQuote : !trackingLink.trim()) || saving} aria-busy={saving || undefined}>
                <span className="position-relative">
                  <span className={saving ? "opacity-0" : undefined}>{quoting ? "Quote " + formatCurrency(total) : "Mark as Shipped"}</span>
                  {saving && <span className="position-absolute top-50 start-50 translate-middle d-flex" aria-hidden="true"><span className="spinner-border spinner-border-sm" /></span>}
                </span>
              </button>
            </div>
          </form>
        </dialog>
      )}



      {showComments && (
        <details className="card mt-3" open={commentsOpen} onToggle={(event) => setCommentsOpen(event.currentTarget.open)}>
          <summary className="p-3 fw-bold">Comments</summary>
          <div className="d-grid px-3 pb-3">
            {!loaded && loading && <LoadingStatus>Loading comments...</LoadingStatus>}
            {loadError && <div className="small text-danger" role="alert">{loadError} <button className="btn btn-link btn-sm" type="button" onClick={() => void loadComments(comments[0]?.id)}>Retry</button></div>}
            {commentsOpen && (comments.length > 0 || hasEarlier) && (
            <div ref={commentList} className="order-comment-list position-relative overflow-y-auto" tabIndex={0} role="region">
              <div className="d-grid gap-2">
                {hasEarlier && <button className="btn btn-link btn-sm" type="button" onClick={() => void loadComments(comments[0]?.id)} disabled={loading} aria-busy={loading || undefined}>
                    <span className="position-relative">
                      <span className={loading ? "opacity-0" : undefined}>Load earlier comments</span>
                      {loading && <span className="position-absolute top-50 start-50 translate-middle d-flex" aria-hidden="true"><span className="spinner-border spinner-border-sm" /></span>}
                    </span>
                  </button>
                }
                {(linked ? [linked, ...comments] : comments).map((comment) => {
                  const canChangeComment = comment.id === lastOwnCommentId;
                  const isEditing = canChangeComment && editingCommentId === comment.id;
                  const isConfirmingDelete = canChangeComment && confirmingDeleteCommentId === comment.id;

                  return (
                    <article key={comment.id} id={`comment-${comment.id}`} className={`card p-3 gap-2 ${comment.authorRole === "admin" ? "order-comment-admin" : ""}`}>
                      {comment === linked && <div className="small text-muted">Linked comment</div>}
                      <div className="d-flex justify-content-between">
                        <div className="mb-0 fw-bold">{comment.authorRole === "admin" ? "Kyra" : order.customerName}</div>
                        <div className="mb-0 small text-body-secondary">{new Date(comment.updatedAt).toLocaleString()}</div>
                      </div>
                      {isEditing ? (
                        <div className="d-grid gap-2">
                          <textarea className="form-control" value={editingBody} onChange={(event) => setEditingBody(event.target.value)} rows={4} />
                          <div className="d-flex flex-wrap gap-2 align-items-center">
                            <button className="btn btn-primary" type="button" onClick={() => void handleCommentSave(comment.id)} disabled={pendingCommentChange !== null || isSubmittingComment} aria-busy={pendingCommentChange === "save" || undefined}>
                              <span className="position-relative">
                                <span className={pendingCommentChange === "save" ? "opacity-0" : undefined}>Save comment</span>
                                {pendingCommentChange === "save" && <span className="position-absolute top-50 start-50 translate-middle d-flex" aria-hidden="true"><span className="spinner-border spinner-border-sm" /></span>}
                              </span>
                            </button>
                            <button className="btn btn-outline-secondary" type="button" disabled={pendingCommentChange !== null} onClick={() => { setEditingCommentId(null); setEditingBody(""); }}>Cancel</button>
                          </div>
                        </div>
                      ) : <p className="mb-0 text-break">{comment.body}</p>}
                      {comment.emailError && <p className="mb-0 small text-danger">{comment.emailError}</p>}
                      {comment.id < 0 && <p className="mb-0 small text-body-secondary">Saving...</p>}
                      {isConfirmingDelete && (
                        <div className="d-flex flex-wrap gap-2 align-items-center">
                          <span className="small">Delete comment?</span>
                          <button className="btn btn-danger" type="button" onClick={() => void handleCommentDelete(comment.id)} disabled={pendingCommentChange !== null || isSubmittingComment} aria-busy={pendingCommentChange === "delete" || undefined}>
                            <span className="position-relative">
                              <span className={pendingCommentChange === "delete" ? "opacity-0" : undefined}>Delete</span>
                              {pendingCommentChange === "delete" && <span className="position-absolute top-50 start-50 translate-middle d-flex" aria-hidden="true"><span className="spinner-border spinner-border-sm" /></span>}
                            </span>
                          </button>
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
                <button className="btn position-absolute top-50 end-0 translate-middle-y d-flex align-items-center p-0 lh-1 text-primary" type="submit" aria-label="Send comment" disabled={pendingCommentChange !== null || isSubmittingComment} aria-busy={isSubmittingComment || undefined}>
                  <span className="position-relative">
                    <span className={isSubmittingComment ? "opacity-0" : undefined}><i className="fa-solid fa-circle-arrow-up fa-2x" aria-hidden="true" /></span>
                    {isSubmittingComment && <span className="position-absolute top-50 start-50 translate-middle d-flex" aria-hidden="true"><span className="spinner-border spinner-border-sm" /></span>}
                  </span>
                </button>
              </div>
              {commentSubmitError && <p className="mt-1 mb-0 text-danger small" role="alert">{commentSubmitError}</p>}
              {commentMessage && <p className="mt-1 mb-0 text-success small" role="status">{commentMessage}</p>}
            </form>}
          </div>
        </details>
      )}

      {error ? <p style={{ margin: 0, color: "var(--danger)" }}>{error}</p> : null}
      {message ? <p style={{ margin: 0, color: "var(--success)" }}>{message}</p> : null}
    </section>
  );
}
