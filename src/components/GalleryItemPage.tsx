import { useEffect, useState } from "react";

import { galleryApi, GalleryItem } from "../api";
import { normalizeEmailInput } from "../inputFormatting";
import LoadingStatus from "./LoadingStatus";
import RefreshableImage from "./RefreshableImage";


type GalleryItemPageProps = {
  itemId: number;
  onBackToGallery: () => void;
  onOpenOrder: (orderNumber: string) => void;
};


export default function GalleryItemPage({ itemId, onBackToGallery, onOpenOrder }: GalleryItemPageProps) {
  const [item, setItem] = useState<GalleryItem | null>(null);
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [inquiryEmail, setInquiryEmail] = useState("");
  const [inquiryBody, setInquiryBody] = useState("");
  const [isSendingInquiry, setIsSendingInquiry] = useState(false);
  const [isStartingCheckout, setIsStartingCheckout] = useState(false);
  const [zoomOrigin, setZoomOrigin] = useState("50% 50%");

  const formatCurrency = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
  const activeImage = item?.images[activeImageIndex] ?? null;
  const renewImage = async (id: number) => (await galleryApi.getItem(itemId)).images.find(image => image.id === id)?.imageUrl;

  const isMobile = window.innerWidth < 576;

  const handleBuy = async () => {
    if (!item || isStartingCheckout) {
      return;
    }
    try {
      setIsStartingCheckout(true);
      setError("");
      const response = await galleryApi.createCheckout(item.id);
      window.location.href = response.url;
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "Unable to start checkout.");
    } finally {
      setIsStartingCheckout(false);
    }
  };

  const handleInquiry = async () => {
    if (!item || isSendingInquiry) {
      return;
    }
    try {
      setIsSendingInquiry(true);
      setError("");
      const customerEmail = normalizeEmailInput(inquiryEmail);
      if (!customerEmail || !inquiryBody.trim()) {
        setError("Email and question message are required.");
        return;
      }
      const order = await galleryApi.createInquiry(item.id, customerEmail, inquiryBody);
      setInquiryEmail("");
      setInquiryBody("");
      onOpenOrder(order.orderNumber);
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "Unable to send question.");
    } finally {
      setIsSendingInquiry(false);
    }
  };

  useEffect(() => {
    let isActive = true;

    async function loadItem() {
      try {
        setIsLoading(true);
        setError("");
        const nextItem = await galleryApi.getItem(itemId);
        if (!isActive) {
          return;
        }
        setItem(nextItem);
        setActiveImageIndex(0);
        setZoomOrigin("50% 50%");
      } catch (nextError) {
        if (isActive) {
          setItem(null);
          setError(nextError instanceof Error ? nextError.message : "Unable to load gallery item.");
        }
      } finally {
        if (isActive) {
          setIsLoading(false);
        }
      }
    }

    void loadItem();
    return () => {
      isActive = false;
    };
  }, [itemId]);

  return (
    <section className="d-grid gap-4">

      <button className="btn btn-outline-secondary me-auto mb-3" type="button" onClick={onBackToGallery}>
        <i className="fa-solid fa-arrow-left" aria-hidden="true" /> Gallery
      </button>


      {isLoading ? 
      <p className="text-muted"><LoadingStatus>Loading gallery item...</LoadingStatus></p>
      : null}
      {error ? 
      <p className="text-danger">{error}</p> 
      : null}


      {!isLoading && item ? (
      <div className="row g-4">
        <div className="col-12 col-lg-7 d-grid">
          <div className="card p-2 d-inline-block mw-100">
            {activeImage ? (
              <div
                className="gallery-item-image-frame d-flex justify-content-center align-items-center p-2"
                onMouseMove={(event) => {
                  const bounds = event.currentTarget.getBoundingClientRect();
                  const x = ((event.clientX - bounds.left) / bounds.width) * 100;
                  const y = ((event.clientY - bounds.top) / bounds.height) * 100;
                  setZoomOrigin(`${Math.min(100, Math.max(0, x))}% ${Math.min(100, Math.max(0, y))}%`);
                }}
                onMouseLeave={() => {
                  setZoomOrigin("50% 50%");
                }}
              >
                <RefreshableImage className="gallery-item-image d-block mw-100 w-auto h-auto" src={activeImage.imageUrl} alt={item.title} renew={() => renewImage(activeImage.id)} style={{ transformOrigin: zoomOrigin }} />
              </div>
            ) : null}
          </div>
          <div className="text-muted text-center small">
            {isMobile ? 
            "" : 
            "Hover over the image to zoom"
            }
          </div>
          {item.images.length > 1 ? (
          <div className="d-flex flex-wrap gap-2 mt-2">
            {item.images.map((image, index) => (
              <button key={image.id} className={`thumbnail-button ${index === activeImageIndex ? "active" : ""}`} type="button" onClick={() => setActiveImageIndex(index)}>
                <RefreshableImage className="thumbnail-image" src={image.imageUrl} loading="lazy" renew={() => renewImage(image.id)} alt={`${item.title} preview ${index + 1}`} />
              </button>
            ))}
          </div>
          ) : null}
        </div>



        <div className="col-12 col-lg-5 d-grid gap-3 align-content-start">
          <div className="d-grid gap-2">
            <h2 className="h2 mb-0">{item.title}</h2>
            <p className="text-muted lh-lg">{item.description}</p>

            {item.priceCents !== null ? 
            <div className="d-flex align-items-start">
              <div className="h3">{formatCurrency(item.priceCents)}</div> 
              <button className="btn btn-primary btn-sm ms-3" type="button" onClick={() => void handleBuy()} disabled={isStartingCheckout} aria-busy={isStartingCheckout || undefined}>
                <span className="position-relative">
                  <span className={isStartingCheckout ? "opacity-0" : undefined}>Buy Now</span>
                  {isStartingCheckout && <span className="position-absolute top-50 start-50 translate-middle d-flex" aria-hidden="true"><span className="spinner-border spinner-border-sm" /></span>}
                </span>
              </button>
            </div>
            : null}
          </div>


          {item.priceCents !== null ? (
            <details className="card p-3">
              <summary className="fw-bold">Ask a question</summary>
              <input className="form-control mt-3" value={inquiryEmail} onChange={(event) => setInquiryEmail(normalizeEmailInput(event.target.value))} placeholder="Your email" type="email" autoCapitalize="none" autoCorrect="off" inputMode="email" />
              <textarea className="form-control mt-1" style={{ resize: "none" }} value={inquiryBody} onChange={(event) => setInquiryBody(event.target.value)} placeholder="Question" rows={2} />                  
              <button className="btn btn-primary w-100 mt-1" type="button" onClick={() => void handleInquiry()} disabled={isSendingInquiry} aria-busy={isSendingInquiry || undefined}>
                <span className="position-relative">
                  <span className={isSendingInquiry ? "opacity-0" : undefined}>Send question</span>
                  {isSendingInquiry && <span className="position-absolute top-50 start-50 translate-middle d-flex" aria-hidden="true"><span className="spinner-border spinner-border-sm" /></span>}
                </span>
              </button>
            </details>
          ) : null}
        </div>
      </div>
      ) : null}
    </section>
  );
}
