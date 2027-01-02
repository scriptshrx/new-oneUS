'use client';

import { useMemo, useState } from 'react';
import styles from './preview.module.css';

type Answer = string | number;
type Answers = Record<number, Answer>;

type Question = {
  id: number;
  prompt: string;
  options?: string[];
  note?: string;
  optional?: boolean;
  kind?: 'text' | 'rating';
};

const steps: { label: string; intro?: string; questions: Question[] }[] = [
  {
    label: 'Your practice',
    questions: [
      { id: 1, prompt: 'What best describes your business?', options: ['MedSpa', 'Clinic', 'Wellness & IV', 'Weight-loss', 'Other'] },
      { id: 2, prompt: 'How many locations do you operate?', options: ['1', '2–3', '4+'] },
      { id: 3, prompt: 'What is your role?', options: ['Owner', 'Practice manager', 'Provider', 'Front desk', 'Other'] },
    ],
  },
  {
    label: 'The leak',
    questions: [
      { id: 4, prompt: 'In a typical week, how many calls, texts, or web inquiries come in after hours or while your team is busy?', options: ['0–5', '6–15', '16–30', '31+'] },
      { id: 5, prompt: 'What happens to those inquiries today?', options: ['Voicemail — we call back next business day', 'Online booking only', 'Answering service', "Staff member’s personal phone", 'They often go unanswered'] },
      { id: 6, prompt: 'How often do patients ask questions before booking?', options: ['Rarely', 'Sometimes', 'Often', 'Almost always'], note: 'Pricing, “which treatment is right for me?” — that kind of thing.' },
      { id: 7, prompt: 'What is your average first-visit ticket?', options: ['Under $200', '$200–$400', '$400–$750', '$750+'] },
    ],
  },
  {
    label: 'Care coordination pain',
    intro: 'Rate each from 1 (not a problem) to 5 (major problem).',
    questions: [
      { id: 8, prompt: 'Missed calls and after-hours inquiries', kind: 'rating' },
      { id: 9, prompt: 'No-shows and last-minute cancellations', kind: 'rating' },
      { id: 10, prompt: 'Intake forms and pre-visit paperwork chasing', kind: 'rating' },
      { id: 11, prompt: "Post-treatment follow-up and rebooking patients when they're due", kind: 'rating' },
      { id: 12, prompt: 'Front-desk staff pulled away from in-person patients to answer phones', kind: 'rating' },
    ],
  },
  {
    label: 'Fit check',
    questions: [
      { id: 13, prompt: 'If ScriptishRx answered, qualified, and booked patients 24/7, how would you feel if you could no longer use it?', options: ['Very disappointed', 'Somewhat disappointed', 'Not disappointed'] },
      { id: 14, prompt: 'Which outcome matters most to you?', options: ['More booked appointments', 'Fewer no-shows', 'Less front-desk workload', 'Better patient experience', 'More rebookings & reviews'] },
      { id: 15, prompt: 'What would a solution like this need to cost per month to feel like a no-brainer?', options: ['Under $300', '$300–$600', '$600–$1,000', '$1,000+ if it books patients'] },
      { id: 16, prompt: 'How soon would you want this live?', options: ['Immediately', 'This quarter', 'Exploring for later', 'Just researching'] },
      { id: 17, prompt: 'What do you use today for booking and patient communication?', kind: 'text', optional: true, note: "Optional — reveals what we'd need to connect to." },
      { id: 18, prompt: "What's the #1 thing that would stop you from adopting an AI care coordinator?", options: ['Patient experience concerns', 'Cost', 'Integration with our systems', 'Staff buy-in', "Nothing — I'd try it"] },
    ],
  },
];

// Copy of the policy and terms text shown in frontend/components/FooterSection.tsx.
const privacyText = `ScriptishRx handles admin work for healthcare practices, protects patient data under HIPAA, and leaves all care decisions to providers. The full policies below govern.\n\nPrivacy in brief\n• We never sell your data or use patient information for marketing.\n• Patient data is handled only for your provider, under a signed HIPAA agreement.\n• Our AI does admin tasks only, is automated, and has human backup.\n• Email info@scriptishrx.com to access or delete your information; reply STOP to end texts.\n\nTerms in brief\n• We are not a medical provider and give no medical advice. In emergencies, call 911.\n• Practices review AI and insurance results and obtain required patient consents.\n• Our liability is capped at 12 months of fees paid.\n• Illinois law and Cook County courts apply.\n\nQuestions? Contact info@scriptishrx.com or 872-873-2880.`;

const inquiryEstimate: Record<string, number> = { '0–5': 3, '6–15': 10.5, '16–30': 23, '31+': 35 };
const bookingShare: Record<string, number> = {
  'Voicemail — we call back next business day': 0.05,
  'Online booking only': 0.09,
  'Answering service': 0.12,
  "Staff member’s personal phone": 0.08,
  'They often go unanswered': 0.03,
};
const ticketEstimate: Record<string, number> = { 'Under $200': 150, '$200–$400': 300, '$400–$750': 575, '$750+': 900 };

function getStepForQuestion(id: number) {
  return id <= 3 ? 0 : id <= 7 ? 1 : id <= 12 ? 2 : 3;
}

function OptionButton({ selected, children, onClick }: { selected: boolean; children: React.ReactNode; onClick: () => void }) {
  return <button type="button" className={`${styles.option} ${selected ? styles.selected : ''}`} aria-pressed={selected} onClick={onClick}>{children}</button>;
}

export default function AssessmentPreview() {
  const [answers, setAnswers] = useState<Answers>({});
  const [activeStep, setActiveStep] = useState(0);
  const [showResults, setShowResults] = useState(false);
  const [showContact, setShowContact] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitErrorCode, setSubmitErrorCode] = useState('');
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [consent, setConsent] = useState(false);
  const [contact, setContact] = useState({ name: '', practice: '', email: '', mobile: '', city: '' });

  const ratingValues = [8, 9, 10, 11, 12].map((id) => Number(answers[id] || 0));
  const answeredRatings = ratingValues.filter((value) => value > 0);
  const ratingsComplete = [8, 9, 10, 11, 12].every((id) => Number(answers[id]) >= 1 && Number(answers[id]) <= 5);
  const leakScore = answeredRatings.length ? Math.round((answeredRatings.reduce((sum, value) => sum + value, 0) / answeredRatings.length) * 20) : 0;
  const careScore = 100 - leakScore;
  const leakColor = leakScore >= 70 ? '#d4524b' : leakScore >= 40 ? '#e49432' : '#3d805d';
  const scoreCircleStyle = { '--score-fill': `${leakScore}%`, '--score-color': leakColor } as React.CSSProperties;
  const weeklyInquiries = inquiryEstimate[String(answers[4] || '0–5')];
  const share = bookingShare[String(answers[5] || 'Online booking only')];
  const ticket = ticketEstimate[String(answers[7] || 'Under $200')];
  const monthlyRevenue = Math.round(weeklyInquiries * share * ticket * 4.3);
  const biggestPain = useMemo(() => {
    const labels = [
      'Missed calls & after-hours inquiries',
      'No-shows & late cancellations',
      'Intake & paperwork chasing',
      'Follow-up & rebooking',
      'Front desk pulled from in-person patients',
    ];
    const scores = labels.map((_, index) => Number(answers[index + 8] || 0));
    const highest = Math.max(...scores);
    return highest ? `${labels[scores.indexOf(highest)]} (${highest}/5)` : 'Not rated yet';
  }, [answers]);

  const answeredCount = Object.keys(answers).filter((key) => key !== '17' || String(answers[17] || '').trim()).length;
  const setAnswer = (id: number, value: Answer) => setAnswers((current) => ({ ...current, [id]: value }));

  const continueStep = () => {
    if (activeStep === 2 && !ratingsComplete) return;
    if (activeStep < 3) setActiveStep((step) => step + 1);
    else setShowContact(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const submitAssessment = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!consent || isSubmitting) return;
    setIsSubmitting(true);
    setSubmitError('');
    setSubmitErrorCode('');
    let failureCode = 'NETWORK_ERROR';
    try {
      const response = await fetch('/assessment/email-score', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contact,
          answers,
          leakScore,
          careScore,
          monthlyRevenue,
          biggestPain,
          consent,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        const code = typeof result.code === 'string' && /^[A-Z0-9_]+$/.test(result.code) ? result.code : 'EMAIL_REQUEST_FAILED';
        failureCode = code;
        setSubmitErrorCode(code);
        throw new Error('The score email could not be sent. Please try again later.');
      }
      setShowContact(false);
      setShowResults(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setSubmitError('We could not send the score email. Your answers are still on this page. Please try again.');
      setSubmitErrorCode(failureCode);
      console.warn(`[assessment-email] ${failureCode}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const stepProgress = showResults ? 100 : ((activeStep + 1) / 5) * 100;

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <a href="/" className={styles.brand} aria-label="ScriptishRx home"><img src="/images/scriptishrx-logo.png" alt="" className={styles.logo} /></a>
        <span className={styles.previewBadge}>PREVIEW ONLY</span>
      </header>

      {!showResults && !showContact ? (
        <>
          <section className={styles.hero}>
            <p className={styles.eyebrow}>SCRIPTISHRX · CARE COORDINATION ASSESSMENT</p>
            <h1>How many patients is your front desk missing?</h1>
            <p className={styles.lede}>Take the 2-minute ScriptishRx Care Coordination Assessment. See your missed-booking leak, your care coordination score, and whether an agentic AI coordinator would pay for itself at your practice.</p>
            <div className={styles.promiseGrid}>
              <article><strong>Answered 24/7</strong><span>Evenings, Sundays, lunch rush — every inquiry picked up and qualified.</span></article>
              <article><strong>Booked &amp; intake-ready</strong><span>Booked into your calendar, forms sent before the visit.</span></article>
              <article><strong>Followed up</strong><span>Reminders, rebooking prompts, human handoff when needed.</span></article>
            </div>
            <button className={styles.startButton} onClick={() => { setActiveStep(0); document.getElementById('assessment-form')?.scrollIntoView({ behavior: 'smooth' }); }}>Start — 18 questions, 2 minutes <span aria-hidden="true">→</span></button>
            <p className={styles.caption}>Built for clinic and MedSpa owners and managers. Your answers shape what we build next.</p>
          </section>

          <section id="assessment-form" className={styles.formShell} aria-label="Assessment questions">
            <div className={styles.progressRow}>
              <div className={styles.progressCopy}>Step {activeStep + 1} of 5 · {steps[activeStep].label}</div>
              <div className={styles.leakCircle} style={scoreCircleStyle} aria-label={`Current leak score ${leakScore}`}><strong>{leakScore}</strong><span>LEAK</span></div>
              <div className={styles.progressTrack}><div style={{ width: `${stepProgress}%` }} /></div>
            </div>
            {activeStep === 2 && <p className={styles.instruction}>{steps[2].intro}</p>}
            <div className={styles.questionList}>
              {steps[activeStep].questions.map((question: Question) => (
                <QuestionBlock key={question.id} question={question} answer={answers[question.id]} onAnswer={(value) => setAnswer(question.id, value)} />
              ))}
            </div>
            <div className={styles.actions}>
              {activeStep > 0 && <button className={styles.backButton} onClick={() => setActiveStep((step) => step - 1)}>← Back</button>}
              <button className={styles.continueButton} onClick={continueStep} disabled={activeStep === 2 && !ratingsComplete}>{activeStep === 3 ? 'See my score' : 'Continue →'}</button>
            </div>
            {activeStep === 2 && !ratingsComplete && <p className={styles.validationMessage} role="status">Please rate all five items before continuing.</p>}
          </section>
        </>
      ) : showContact ? (
        <section className={styles.results}>
          <p className={styles.eyebrow}>PREVIEW ONLY · STEP 5 OF 5</p>
          <h1>Where should we email your score?</h1>
          <p className={styles.resultCopy}>Submit the existing contact form to see your Leak Score and email it to you. A copy of your details and score will also go to support@scriptishrx.net.</p>
          <form className={styles.previewForm} onSubmit={submitAssessment}>
            <h2>Your score will be emailed</h2>
            <p className={styles.previewNote}>Preview only. This sends an email but does not save your details in this app or contact you by phone.</p>
            <div className={styles.contactGrid}>
              <label>Name *<input required maxLength={100} value={contact.name} onChange={(event) => setContact({ ...contact, name: event.target.value })} autoComplete="name" /></label>
              <label>Practice name *<input required maxLength={120} value={contact.practice} onChange={(event) => setContact({ ...contact, practice: event.target.value })} /></label>
              <label>Work email *<input required type="email" maxLength={254} value={contact.email} onChange={(event) => setContact({ ...contact, email: event.target.value })} autoComplete="email" /></label>
              <label>Mobile<input type="tel" maxLength={40} value={contact.mobile} onChange={(event) => setContact({ ...contact, mobile: event.target.value })} autoComplete="tel" /></label>
              <label>City<input maxLength={100} value={contact.city} onChange={(event) => setContact({ ...contact, city: event.target.value })} autoComplete="address-level2" /></label>
            </div>
            <label className={styles.consent}><input required type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} /><span>Email me my assessment results and score.</span></label>
            <p className={styles.consentNote}>Your score and details are emailed to you and copied to support@scriptishrx.net. Read our <button type="button" className={styles.textLink} onClick={() => setPrivacyOpen(true)}>Privacy Policy</button>.</p>
            {submitError && <p className={styles.validationMessage} role="alert">{submitError}<small style={{ display: 'block', marginTop: 6 }}>Error code: {submitErrorCode || 'NETWORK_ERROR'}</small></p>}
            <div className={styles.actions}>
              <button type="button" className={styles.backButton} onClick={() => { setShowContact(false); setActiveStep(3); }}>← Back</button>
              <button type="submit" className={styles.continueButton} disabled={!consent || isSubmitting}>{isSubmitting ? 'Sending…' : 'Email my score'}</button>
            </div>
          </form>
        </section>
      ) : (
        <section className={styles.results}>
          <p className={styles.eyebrow}>YOUR RESULTS · EMAILED</p>
          <h1>Your Leak Score: {leakScore}/100</h1>
          <p className={styles.resultCopy}>A higher Leak Score means more care coordination problems and more missed opportunity. Your Care Coordination Score is {careScore}/100.</p>
          <div className={styles.resultCard}>
            <div className={styles.resultRing} style={scoreCircleStyle}><strong>{leakScore}</strong><span>LEAK SCORE</span></div>
            <p className={styles.estimateLabel}>Estimated first-visit revenue at stake</p>
            <p className={styles.money}>${monthlyRevenue}<small>/ month</small></p>
            <p className={styles.estimateText}>Estimate only, not a guarantee: {weeklyInquiries} after-hours/busy inquiries a week × {Math.round(share * 100)}% estimated booking share × ${ticket} average first visit × 4.3 weeks = ${monthlyRevenue}/month (about ${monthlyRevenue * 12}/year).</p>
            <p className={styles.biggest}>Your biggest pain: <strong>{biggestPain}</strong></p>
          </div>
          <div className={styles.scoreRows}>
            {[8, 9, 10, 11, 12].map((id, index) => {
              const labels = ['Missed calls & after-hours inquiries', 'No-shows & late cancellations', 'Intake & paperwork chasing', 'Follow-up & rebooking', 'Front desk pulled from in-person patients'];
              const value = Number(answers[id] || 1);
              return <div className={styles.scoreRow} key={id}><span>{labels[index]}</span><span className={styles.bar}><i style={{ width: `${value * 20}%` }} /></span><strong>{value}/5</strong></div>;
            })}
          </div>
          <p className={styles.resultCopy}>ScriptishRx would cover Sundays, Mondays, evenings, and busy front-desk moments at your practice — answering, qualifying, booking, sending intake, reminding, and prompting rebooking, with human handoff when needed.</p>

          <section className={styles.assumptions}>
            <h2>Scoring assumptions — proposed, not approved</h2>
            <ul>
              <li>The five 1–5 problem ratings count equally. Their average × 20 is the Leak Score (0–100); Care Coordination Score is 100 minus that score.</li>
              <li>Weekly inquiry bands use estimates of 3, 10.5, 23, and 35 inquiries. These are planning assumptions, not measured counts.</li>
              <li>Estimated booking share by current handling: voicemail 5%, online booking only 9%, answering service 12%, staff personal phone 8%, often unanswered 3%.</li>
              <li>First-visit ticket bands use $150, $300, $575, and $900 respectively.</li>
              <li>Monthly estimate uses weekly inquiries × estimated booking share × average first visit × 4.3 weeks.</li>
            </ul>
            <p>These assumptions need your approval before this score or estimate is used with visitors.</p>
          </section>

          <p className={styles.previewNote}>Preview only · your score was emailed to {contact.email} and copied to support@scriptishrx.net. Details are not stored by this app.</p>
          <a className={styles.reviewButton} href="https://calendly.com/scriptishrx" target="_blank" rel="noopener noreferrer">Book a 20-min workflow review</a>
          <button className={styles.retake} onClick={() => { setAnswers({}); setShowResults(false); setShowContact(false); setActiveStep(0); setContact({ name: '', practice: '', email: '', mobile: '', city: '' }); setConsent(false); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Retake assessment</button>
        </section>
      )}

      <footer className={styles.footer}>Preview only · Contact details are emailed only after you choose “Email my score”; they are not stored by this app.</footer>
      {privacyOpen && <div className={styles.modalBackdrop} role="presentation" onClick={() => setPrivacyOpen(false)}><section className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="privacy-title" onClick={(event) => event.stopPropagation()}><button className={styles.modalClose} onClick={() => setPrivacyOpen(false)} aria-label="Close privacy policy">×</button><h2 id="privacy-title">ScriptishRx Privacy Policy &amp; Terms of Service</h2><p>{privacyText}</p><button className={styles.backButton} onClick={() => setPrivacyOpen(false)}>Close</button></section></div>}
    </main>
  );
}

function QuestionBlock({ question, answer, onAnswer }: { question: Question; answer: Answer | undefined; onAnswer: (value: Answer) => void }) {
  return (
    <article className={styles.question}>
      <h2><span>{question.id}.</span> {question.prompt}</h2>
      {question.note && <p className={styles.questionNote}>{question.note}</p>}
      {question.kind === 'rating' ? (
        <div className={styles.ratingCard}>
          <div className={styles.ratingOptions}>{[1, 2, 3, 4, 5].map((rating) => <OptionButton key={rating} selected={answer === rating} onClick={() => onAnswer(rating)}>{rating}</OptionButton>)}</div>
          <div className={styles.ratingLabels}><span>Not a problem</span><span>Major problem</span></div>
        </div>
      ) : question.kind === 'text' ? (
        <input className={styles.textInput} aria-label={question.prompt} placeholder="e.g. Boulevard, Zenoti, Square, phone + paper" value={String(answer || '')} onChange={(event) => onAnswer(event.target.value)} />
      ) : (
        <div className={styles.options}>{question.options?.map((option) => <OptionButton key={option} selected={answer === option} onClick={() => onAnswer(option)}>{option}</OptionButton>)}</div>
      )}
      {question.optional && <span className={styles.optional}>Optional</span>}
    </article>
  );
}
