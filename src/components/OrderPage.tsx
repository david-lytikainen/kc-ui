import { ChangeEvent, FormEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Order, orderApi, OrderFile } from "../api";
import LoadingStatus from "./LoadingStatus";
import PendingButton from "./PendingButton";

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
  const [commentBody, setCommentBody] = useState("");
  const [commentSubmitError, setCommentSubmitError] = useState("");
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);
  const [pendingCommentChange, setPendingCommentChange] = useState<"save" | "delete" | null>(null);
  const [pendingEmailCommentIds, setPendingEmailCommentIds] = useState<number[]>([]);
  const [emailSentFeedbackIds, setEmailSentFeedbackIds] = useState<number[]>([]);
  const emailFeedbackTimers = useRef(new Map<number, number>());
  const commentRefreshVersion = useRef(0);
  const [editingCommentId, setEditingCommentId] = useState<number | null>(null);
  const [confirmingDeleteCommentId, setConfirmingDeleteCommentId] = useState<number | null>(null);
  const [editingBody, setEditingBody] = useState("");
  const [commentsOpen, setCommentsOpen] = useState(() => window.location.hash.startsWith("#comment-"));
  const commentList = useRef<HTMLDivElement>(null);
  const hasScrolledComments = useRef(false);
  const [quoteItems, setQuoteItems] = useState<QuoteDraftItem[]>([{ label: "", amount: "" }]);
  const editorDialog = useRef<HTMLDialogElement>(null);
  const imageDialog = useRef<HTMLDialogElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const [selectedImage, setSelectedImage] = useState<OrderFile | null>(null);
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

  const clearFinishedEmailChecks = useCallback((comments: Order["comments"]) => {
    setPendingEmailCommentIds((current) => {
      const pending = current.filter((id) => comments.some((comment) => comment.id === id && !comment.emailError));
      return pending.length === current.length ? current : pending;
    });
  }, []);

  const applyOrder = useCallback((nextOrder: Order) => {
    setOrder(nextOrder);
    clearFinishedEmailChecks(nextOrder.comments);
  }, [clearFinishedEmailChecks]);

  const clearFeedback = () => {
    setError("");
    setMessage("");
  };

  const reloadOrder = useCallback(async () => {
    applyOrder(await orderApi.get(orderNumber, authToken));
  }, [applyOrder, authToken, orderNumber]);

  const reloadComments = useCallback(async () => {
    const version = ++commentRefreshVersion.current;
    const comments = await orderApi.listComments(orderNumber);
    if (version !== commentRefreshVersion.current) return;

    setOrder((current) => current ? {
      ...current,
      comments: [...comments, ...current.comments.filter((comment) => comment.id < 0)],
    } : current);
    clearFinishedEmailChecks(comments);
  }, [clearFinishedEmailChecks, orderNumber]);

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
            applyOrder(confirmed);
            setMessage("Payment confirmed.");
            if (!authToken) return;
          }
        }
        const nextOrder = await orderApi.get(orderNumber, authToken);
        if (isActive) applyOrder(nextOrder);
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
  }, [applyOrder, authToken, orderNumber]);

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

  useEffect(() => {
    if (!pendingEmailCommentIds.length) {
      return;
    }

    let cancelled = false;
    async function checkEmailStatus() {
      try {
        await reloadComments();
      } catch {
        // Retry if the comment status request temporarily fails.
      }
      if (!cancelled) timeoutId = window.setTimeout(checkEmailStatus, 1500);
    }

    let timeoutId = window.setTimeout(checkEmailStatus, 1500);
    return () => {
      cancelled = true;
      window.clearTimeout(timeoutId);
    };
  }, [pendingEmailCommentIds, reloadComments]);

  useEffect(() => {
    if (!order) return;
    const newlySentIds = pendingEmailCommentIds.filter((id) =>
      order.comments.some((comment) => comment.id === id && comment.emailSentAt) && !emailFeedbackTimers.current.has(id)
    );
    if (!newlySentIds.length) return;

    setEmailSentFeedbackIds((current) => [...current, ...newlySentIds]);
    newlySentIds.forEach((id) => {
      const timeoutId = window.setTimeout(() => {
        setEmailSentFeedbackIds((current) => current.filter((currentId) => currentId !== id));
        emailFeedbackTimers.current.delete(id);
      }, 5000);
      emailFeedbackTimers.current.set(id, timeoutId);
    });
    setPendingEmailCommentIds((current) => current.filter((id) => !newlySentIds.includes(id)));
  }, [order, pendingEmailCommentIds]);

  useEffect(() => () => {
    emailFeedbackTimers.current.forEach((timeoutId) => window.clearTimeout(timeoutId));
  }, []);

  const ownRole = viewerIsAdmin ? "admin" : "customer";

  const comments = order?.comments ?? [];
  const lastComment = comments[comments.length - 1];
  const lastCommentId = lastComment?.id;
  const lastOwnCommentId = lastComment?.authorRole === ownRole && lastComment.id > 0 ? lastComment.id : null;
  const showComments = !isGalleryOrder || !order?.paymentPending;

  useEffect(() => {
    if (editingCommentId !== null && editingCommentId !== lastOwnCommentId) {
      setEditingCommentId(null);
      setEditingBody("");
    }
    if (confirmingDeleteCommentId !== null && confirmingDeleteCommentId !== lastOwnCommentId) {
      setConfirmingDeleteCommentId(null);
    }
  }, [lastOwnCommentId, editingCommentId, confirmingDeleteCommentId]);

  useLayoutEffect(() => {
    const list = commentList.current;
    if (!commentsOpen || !list) return;

    const linkedComment = hasScrolledComments.current ? null : document.getElementById(window.location.hash.slice(1));
    list.scrollTop = linkedComment && list.contains(linkedComment) ? linkedComment.offsetTop : list.scrollHeight;
    hasScrolledComments.current = true;
  }, [commentsOpen, isLoading, showComments, lastCommentId, editingCommentId, confirmingDeleteCommentId]);

  const handleCommentSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextBody = commentBody.trim();
    if (!nextBody || !order || isSubmittingComment || pendingCommentChange) {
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
      // A refresh that started before this response may still have an older comment list.
      commentRefreshVersion.current++;
      setOrder((current) => {
        if (!current) return current;
        const comments = current.comments.filter((comment) => comment.id !== tempCommentId);
        if (!comments.some((comment) => comment.id === savedComment.id)) comments.push(savedComment);
        return { ...current, comments };
      });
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
    if (commentId !== lastOwnCommentId || pendingCommentChange || isSubmittingComment) return;
    setPendingCommentChange("save");
    try {
      clearFeedback();
      await orderApi.updateComment(orderNumber, commentId, editingBody, authToken);
      await reloadComments().finally(() => {
        setEditingCommentId(null);
        setEditingBody("");
      });
      setMessage("Comment updated.");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "Unable to update comment.");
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
      await reloadComments().finally(() => setConfirmingDeleteCommentId(null));
      setMessage("Comment deleted.");
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "Unable to delete comment.");
    } finally {
      setPendingCommentChange(null);
    }
  };

  const handleCreateCheckout = async () => {
    if (isStartingCheckout) return;
    setIsStartingCheckout(true);
    try {
      clearFeedback();
      const response = isGalleryInquiry ? await orderApi.createGalleryInquiryCheckout(orderNumber) : await orderApi.createCheckout(orderNumber);
      window.location.href = response.url;
    } catch (nextError) {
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
      applyOrder(nextOrder);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "Unable to save quote.");
    }
  };

  const handleStatusUpdate = async (status: string) => {
    try {
      clearFeedback();
      const nextOrder = await orderApi.updateStatus(token, orderNumber, status, trackingLink);
      editorDialog.current?.close();
      applyOrder(nextOrder);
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
      const nextOrder = await orderApi.submitReview(orderNumber, reviewRating, nextBody);
      applyOrder(nextOrder);
      setReviewBody("");
      setReviewRating(5);
      setMessage(nextOrder.review?.discountAwarded ? "Review submitted. Your 10% reward code is below." : "Review submitted.");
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
  const canPay = !viewerIsAdmin && (stage === "Payment" || isGalleryInquiry) && !!order.quoteAmountCents;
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
            <p className="mb-0 small text-success">Your 10% reward code: <strong>{submittedReview.discountCode}</strong>.<br></br> Enter it in Stripe Checkout.</p>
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
          <PendingButton className="btn btn-primary w-100 mt-1" type="submit" pending={isSubmittingReview}>Submit review</PendingButton>
          {reviewError && <p className="mb-0 small text-danger" role="alert">{reviewError}</p>}
        </form>
        ) : null}
      </section>
      ) : null}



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
          <PendingButton className="btn btn-primary" type="button" pending={saving} onClick={() => void handleMarkDelivered()}>Mark as Delivered</PendingButton>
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
      

      {order.quoteAmountCents !== null &&
      <div className="my-3">
        <details key={stage} open={stage === "Payment" || isGalleryInquiry}>
          <summary className="h3">
            <div className="d-inline-flex align-items-center">
              <span>{formatCurrency(order.payableAmountCents ?? order.quoteAmountCents)}</span>
              {paid && 
              <small className="badge border text-success ms-3 fs-6">Paid</small>
              }
              {canPay && 
              <PendingButton className="btn btn-primary ms-3" type="button" pending={isStartingCheckout} onClick={event => { event.preventDefault(); void handleCreateCheckout(); }}>Pay Now</PendingButton>
              }
            </div>
          </summary>
          {(order.quoteItems.length ? order.quoteItems : [{ id: 0, label: order.categoryName, amountCents: order.quoteAmountCents }]).map(item =>
            <div className="quote-line" key={item.id}><span>{item.label}</span><span>{formatCurrency(item.amountCents)}</span></div>)}
          {order.appliedReviewDiscountCents > 0 && <p>Review discount: -{formatCurrency(order.appliedReviewDiscountCents)}</p>}
        </details>
        {canPay && <p className="small text-body-secondary mb-0">{order.reviewDiscountAvailable ? "Your unused 10% review reward will be applied automatically in Stripe Checkout." : ""}</p>}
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
              <img className="d-block w-100 h-100 object-fit-cover" src={file.fileUrl} alt={file.fileName} />
            </button>)
            }
            {(order.orderKind !== "gallery_inquiry" && order.orderKind !== "gallery") &&
            <PendingButton className="order-image-thumbnail btn p-0 flex-shrink-0 border rounded bg-body-tertiary text-body-secondary" type="button" pending={isUploadingImage} onClick={() => imageInput.current?.click()} aria-label="Add image">
              <i className="fa-solid fa-plus fa-lg" aria-hidden="true" />
            </PendingButton>
            }
          </div>
          <input className="d-none" ref={imageInput} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" onChange={handleImageUpload} />
        </div>
      </details>
      <dialog ref={imageDialog} className="image-viewer-dialog" aria-label={selectedImage?.fileName ?? "Order image"} onClick={event => { if (event.target === event.currentTarget) imageDialog.current?.close(); }}>
        <button type="button" className="image-viewer-close" aria-label="Close" title="Close" onClick={() => imageDialog.current?.close()}><i className="fa-solid fa-xmark" aria-hidden="true" /></button>
        {selectedImage && orderImages.length > 1 && <>
          <button type="button" className="image-viewer-arrow image-viewer-previous" aria-label="Previous" title="Previous" onClick={() => moveImage(-1)}><i className="fa-solid fa-chevron-left" aria-hidden="true" /></button>
          <button type="button" className="image-viewer-arrow image-viewer-next" aria-label="Next" title="Next" onClick={() => moveImage(1)}><i className="fa-solid fa-chevron-right" aria-hidden="true" /></button>
        </>}
        {selectedImage && <img src={selectedImage.fileUrl} alt={selectedImage.fileName} />}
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
              <PendingButton className="btn btn-primary w-100" type="submit" pending={saving} disabled={quoting ? !validQuote : !trackingLink.trim()}>{quoting ? "Quote " + formatCurrency(total) : "Mark as Shipped"}</PendingButton>
            </div>
          </form>
        </dialog>
      )}



      {showComments &&
      <details className="card mt-3" open={commentsOpen} onToggle={(event) => setCommentsOpen(event.currentTarget.open)}>
        <summary className="p-3 fw-bold">Comments</summary>
        <div className="d-grid px-3 pb-3">
          {comments.length > 0 && (
          <div ref={commentList} className="order-comment-list position-relative overflow-y-auto" tabIndex={0} role="region">
            <div className="d-grid gap-2">
              {comments.map((comment) => {
                const canChangeComment = comment.id === lastOwnCommentId;
                const isEditing = canChangeComment && editingCommentId === comment.id;
                const isConfirmingDelete = canChangeComment && confirmingDeleteCommentId === comment.id;

                return (
                  <article key={comment.id} id={`comment-${comment.id}`} className={`card p-3 gap-2 ${comment.authorRole === "admin" ? "order-comment-admin" : ""}`}>
                    <div className="d-flex justify-content-between">
                      <div className="mb-0 fw-bold">{comment.authorRole === "admin" ? "Kyra" : order.customerName}</div>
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
                        {emailSentFeedbackIds.includes(comment.id) && <p className="mb-0 small text-body-secondary">Email has been sent.</p>}
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </div>
          )}
          {comments.length > 0 && <div className="mt-2"></div>}
          <form onSubmit={handleCommentSubmit} className="d-grid">
            <div className="position-relative">
              <textarea className="form-control" style={{ resize: "none", paddingRight: "35px" }} value={commentBody} onChange={(event) => setCommentBody(event.target.value)} placeholder="Add a comment" rows={2} />
              <PendingButton className="btn position-absolute top-50 end-0 translate-middle-y d-flex align-items-center p-0 lh-1 text-primary" type="submit" aria-label="Send comment" pending={isSubmittingComment} disabled={pendingCommentChange !== null}>
                <i className="fa-solid fa-circle-arrow-up fa-2x" aria-hidden="true" />
              </PendingButton>
            </div>
            {commentSubmitError && <p className="mt-1 mb-0 text-danger small" role="alert">{commentSubmitError}</p>}
          </form>
        </div>
      </details>}


      {error ? <p style={{ margin: 0, color: "var(--danger)" }}>{error}</p> : null}
      {message ? <p style={{ margin: 0, color: "var(--success)" }}>{message}</p> : null}
    </section>
  );
}
