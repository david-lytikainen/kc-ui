import { ChangeEvent, FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { Order, orderApi, OrderFile } from "../api";
import LoadingStatus from "./LoadingStatus";
import OrderComments from "./OrderComments";
import PendingButton from "./PendingButton";
import RefreshableImage from "./RefreshableImage";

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
  const renewImage = async (id: number) => (await orderApi.getImage(orderNumber, id)).fileUrl;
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



      {!viewerIsAdmin && quoting && <p className="small text-muted mb-0">Kyra will email you a quote. You can add photos or questions here!</p>}
      {!viewerIsAdmin && isGalleryInquiry && !purchasedByAnotherBuyer && <p className="small text-muted mb-0">Kyra has been notified. You can wait for a reply or Buy Now at any time!</p>}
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
              <PendingButton className="btn btn-primary text-nowrap" type="button" pending={isStartingCheckout} onClick={event => { event.preventDefault(); void handleCreateCheckout(); }}>{isGalleryInquiry ? "Buy Now" : "Pay Now"}</PendingButton>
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
              <RefreshableImage className="d-block w-100 h-100 object-fit-cover" src={file.fileUrl} alt={file.fileName} loading="lazy" renew={() => renewImage(file.id)} />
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
        {selectedImage && <RefreshableImage src={selectedImage.fileUrl} alt={selectedImage.fileName} renew={() => renewImage(selectedImage.id)} />}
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



      {(!isGalleryOrder || !order.paymentPending) &&
        <OrderComments orderNumber={orderNumber} customerName={order.customerName} viewerIsAdmin={viewerIsAdmin} authToken={authToken} />}

      {error ? <p style={{ margin: 0, color: "var(--danger)" }}>{error}</p> : null}
      {message ? <p style={{ margin: 0, color: "var(--success)" }}>{message}</p> : null}
    </section>
  );
}
