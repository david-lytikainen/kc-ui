type PrivacyPolicyProps = {
  contactEmail: string;
  onHomeClick: () => void;
};

export default function PrivacyPolicy({ contactEmail, onHomeClick }: PrivacyPolicyProps) {
  return (
    <div className="col-12 col-lg-10 col-xl-8 mx-auto">
      <button className="btn btn-outline-secondary mb-4" type="button" onClick={onHomeClick}>
        <i className="fa-solid fa-arrow-left" aria-hidden="true" /> Home
      </button>


      <article className="card p-3 p-sm-4 p-md-5 mt-2">
        <h1 className="text-center fw-bold text-primary mb-2">Privacy Policy</h1>
        <p className="text-center text-body-secondary small mb-4">Updated <time dateTime="2026-12-17">December 17, 2026</time></p>
        <p className="mb-4">This policy explains how Kyra&apos;s Creations handles personal information when you browse the gallery, request custom artwork, buy a piece, or use an order page.</p>

        <section className="mb-4">
          <h2 className="fs-5 fw-semibold">What we collect</h2>
          <ul className="mb-0">
            <li className="mb-2"><strong>Commissions and inquiries.</strong> A commission request includes your name, email address, phone number, artwork instructions, and size. You can also upload reference images. A gallery inquiry includes your email address and question.</li>
            <li className="mb-2"><strong>Order activity.</strong> We store order numbers, quotes, messages, tracking details, and delivery status. If you leave a review, we store your rating, review text, and any reward code and redemption details.</li>
            <li className="mb-2"><strong>Checkout.</strong> Stripe collects card and billing details on its checkout page. We receive the information needed to handle the order, such as your name, email address, shipping details where applicable, payment status, amount, and checkout identifiers. Full card numbers and security codes are entered on Stripe&apos;s page.</li>
            <li><strong>Site use.</strong> Our hosting services may record technical details such as IP address, browser type, and request times to help operate and troubleshoot the site.</li>
          </ul>
        </section>

        <section className="mb-4">
          <h2 className="fs-5 fw-semibold">How we use your information</h2>
          <p className="mb-0">We use this information to answer questions, prepare quotes and artwork, process payments, ship orders, send order updates, and manage reviews and rewards. We also use it to support customers, protect the shop from misuse, resolve disputes, and meet accounting and legal obligations.</p>
        </section>

        <section className="mb-4">
          <h2 className="fs-5 fw-semibold">Who can see your information</h2>
          <p>Our hosting, storage, and email providers help run the shop. Amazon S3 stores uploaded images, Stripe processes payments, and shipping carriers receive the details needed for delivery. We may disclose information when required by law. Service providers may process information outside your country.</p>
          <p>Shop management tools require administrator sign-in. The site uses expiring download links to serve reference images.</p>
          <p className="mb-0">Anyone with your order link or order number can open the order page, which can show your contact details, instructions, reference images, comments, review, and delivery details. Keep your link private and upload only images you have permission to share. Reference uploads are attached to your order. Published gallery listings are visible to anyone.</p>
        </section>

        <section className="mb-4">
          <h2 className="fs-5 fw-semibold">Browser storage and other sites</h2>
          <p className="mb-0">The shop uses browser storage to keep administrators signed in and let shoppers resume checkout in the same tab. The storefront behaves the same when a browser sends a Do Not Track signal. If you visit a linked service such as Stripe or Instagram, that service handles your information under its own privacy policy. See <a href="https://stripe.com/privacy" target="_blank" rel="noreferrer">Stripe&apos;s Privacy Policy</a> for details about checkout.</p>
        </section>

        <section className="mb-4">
          <h2 className="fs-5 fw-semibold">How long we keep information</h2>
          <p className="mb-0">Retention depends on the record. Order records and reference images can remain available after delivery for customer support and dispute resolution. We keep payment and order records as needed to meet applicable accounting and legal obligations. You can ask us about removing reference images or other personal information.</p>
        </section>

        <section className="mb-4">
          <h2 className="fs-5 fw-semibold">Your choices and rights</h2>
          <p>You can ask to access, correct, or delete personal information, including reference images. Depending on where you live, you may also be able to request a portable copy, object to or restrict certain uses, or file a complaint with your local privacy authority. We may verify your identity before acting on a request, and legal obligations may require us to keep some records.</p>
          <p className="mb-0">The shop is intended for customers who can place an order. If you believe a child provided personal information without appropriate permission, please contact us.</p>
        </section>

        <section>
          <h2 className="fs-5 fw-semibold">Contact and policy updates</h2>
          <p>For privacy questions or requests, email <a className="text-break" href={`mailto:${contactEmail}`}>{contactEmail}</a>. If you have an order, include its number so we can locate the record.</p>
          <p className="mb-0">When this policy changes, we’ll post the revised policy here and update the date above.</p>
        </section>
      </article>
    </div>
  );
}
