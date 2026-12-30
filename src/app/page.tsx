import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight, ArrowUp, ArrowUpRight, BarChart3, BookOpen, ChevronDown,
  CircleHelp, FileText, FlaskConical, Gauge, LayoutDashboard, ListChecks,
  LockKeyhole, ScanLine, UploadCloud,
} from "lucide-react";
import { Brand } from "@/components/brand";
import { demoAnalysis } from "@/domain/demo";
import { defaultWeights } from "@/domain/engine";
import styles from "./landing.module.css";

export const metadata: Metadata = {
  title: { absolute: "ExamLens AI | Know what matters before your next exam" },
  description: "Turn past examination papers and your syllabus into ranked revision priorities, mock papers and a study plan.",
};

const workflow = [
  {
    icon: UploadCloud,
    title: "Bring your past papers",
    description: "Create a workspace for your subject. Add previous-year papers and your current syllabus.",
  },
  {
    icon: ScanLine,
    title: "Review what repeats",
    description: "Adaption extracts and groups questions that test the same concept. Open any ranked topic to see the questions behind it.",
  },
  {
    icon: ListChecks,
    title: "Put your revision to work",
    description: "Generate a syllabus-aligned mock paper, then build a revision plan around your available study time.",
  },
];

const scoring = [
  { key: "frequency", label: "Historical frequency" },
  { key: "syllabus", label: "Syllabus relevance" },
  { key: "recency", label: "Recency" },
  { key: "marks", label: "Marks weightage" },
  { key: "recurrence", label: "Recurring question formats" },
] as const;

const faq = [
  {
    question: "Can ExamLens tell me what will be on my exam?",
    answer: "ExamLens ranks topics for revision using past papers and your current syllabus. A priority score is a guide to where to spend your study time. Future papers remain unknown.",
  },
  {
    question: "What if I have only one or two past papers?",
    answer: "You can still extract questions and review how they map to the syllabus. Evidence labels help you judge how much to rely on a ranking. Historical validation needs several dated sessions.",
  },
  {
    question: "What about topics that are new to the syllabus?",
    answer: "Confirmed new topics can still be prioritised when no past paper has tested them. The score uses the available syllabus evidence and the dashboard shows the lack of historical evidence.",
  },
  {
    question: "Can I use it for another course or university?",
    answer: "Each workspace builds its own topic map from the syllabus and papers you provide. You can create separate workspaces for different subjects and exam patterns.",
  },
];

function ProductPreview() {
  const topics = demoAnalysis.ranking.slice(0, 4);
  return (
    <section className={styles.preview} aria-label="Operating Systems demo results">
      <header className={styles.previewBar}>
        <span className={styles.previewIdentity}><ScanLine size={17} aria-hidden /> ExamLens AI</span>
        <span className={styles.previewBadge}><span /> Synthetic demo</span>
      </header>
      <div className={styles.previewLayout}>
        <div className={styles.previewSidebar} aria-hidden>
          <span><LayoutDashboard size={14} /> Overview</span>
          <span><FileText size={14} /> Documents</span>
          <span className={styles.previewActive}><BarChart3 size={14} /> Analysis</span>
          <span><BookOpen size={14} /> Mock Papers</span>
          <span><FlaskConical size={14} /> Validation</span>
        </div>
        <div className={styles.previewContent}>
          <div className={styles.previewHeading}>
            <div>
              <p>EXAM ANALYSIS</p>
              <h2>Operating Systems</h2>
            </div>
            <span className={styles.previewHeadingIcon}><Gauge size={21} aria-hidden /></span>
          </div>
          <dl className={styles.previewStats}>
            <div><dt>Papers analysed</dt><dd>{demoAnalysis.selected.length}</dd></div>
            <div><dt>Questions extracted</dt><dd>{demoAnalysis.questionCount}</dd></div>
            <div><dt>Syllabus topics</dt><dd>{demoAnalysis.ranking.length}</dd></div>
          </dl>
          <div className={styles.previewRanking}>
            <div className={styles.previewRankingHead}>
              <h3>Topic priorities</h3>
              <span>Score / 100</span>
            </div>
            <ul>
              {topics.map(topic => (
                <li key={topic.id}>
                  <div className={styles.previewTopic}>
                    <strong>{topic.title}</strong>
                    <span>{topic.frequency} of {demoAnalysis.selected.length} papers</span>
                  </div>
                  <div className={styles.previewScore} aria-label={`Priority score ${topic.score} out of 100`}>
                    <div className={styles.previewTrack} aria-hidden><span style={{ width: `${topic.score}%` }} /></div>
                    <strong>{topic.score}</strong>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
      <footer className={styles.previewFooter}>
        <span><span className={styles.previewDot} /> Computed from synthetic papers</span>
        <Link href="/demo?view=analysis">Open analysis <ArrowUpRight size={13} aria-hidden /></Link>
      </footer>
    </section>
  );
}

export default function HomePage() {
  return (
    <div className={styles.site}>
      <header id="landing-top" className={styles.header}>
        <div className={styles.headerInner}>
          <Brand className={styles.brand} />
          <nav className={styles.navigation} aria-label="Main navigation">
            <a href="#workflow">How it works</a>
            <a href="#methodology">Methodology</a>
            <a href="#faq">FAQ</a>
          </nav>
          <div className={styles.headerActions}>
            <Link className={styles.signIn} href="/sign-in">Sign in</Link>
            <Link className={styles.headerButton} href="/sign-in?mode=signup">Get started <ArrowUpRight size={15} aria-hidden /></Link>
          </div>
        </div>
      </header>

      <main>
        <div className={styles.heroBackdrop}>
          <section className={styles.hero} aria-labelledby="hero-heading">
            <div className={styles.heroContent}>
              <p className={styles.kicker}><span /> Exam preparation, backed by evidence</p>
              <h1 id="hero-heading">Stop guessing <em>what to study.</em></h1>
              <p className={styles.heroDescription}>Upload your past papers and syllabus. Discover which topics recur, see the evidence behind each ranking and turn it into a plan for your next exam.</p>
              <div className={styles.heroActions}>
                <Link className={styles.primary} href="/sign-in?mode=signup">Create a workspace <ArrowRight size={18} aria-hidden /></Link>
                <Link className={styles.secondary} href="/demo">Explore the demo <ArrowUpRight size={17} aria-hidden /></Link>
              </div>
              <p className={styles.heroNote}>Explore the Operating Systems demo without an account.</p>
            </div>
            <ProductPreview />
          </section>
        </div>

        <section id="workflow" className={styles.workflow} aria-labelledby="workflow-heading">
          <header className={styles.sectionHeading}>
            <p className={styles.sectionLabel}>How it works</p>
            <h2 id="workflow-heading">From past papers to a study plan</h2>
          </header>
          <div className={styles.workflowGrid}>
            {workflow.map(({ icon: Icon, title, description }) => (
              <article className={styles.workflowItem} key={title}>
                <span className={styles.workflowIcon}><Icon size={22} strokeWidth={1.8} aria-hidden /></span>
                <h3>{title}</h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="methodology" className={styles.method} aria-labelledby="method-heading">
          <div>
            <p className={styles.sectionLabel}>Methodology</p>
            <h2 id="method-heading">Every score has a paper trail</h2>
            <p>Adaption interprets academic wording, links questions to syllabus topics and helps generate practice material. A statistical engine calculates the priority scores from the evidence.</p>
            <p>Backtesting ranks topics using earlier papers and checks them against a later held-out paper under the same conditions as the baseline rankings.</p>
            <Link href="/demo?view=analysis" className={styles.textLink}>Explore the demo evidence <ArrowUpRight size={15} aria-hidden /></Link>
          </div>
          <div className={styles.methodBreakdown}>
            <h3>Default scoring weights</h3>
            <p>Weights adjust when an evidence source is unavailable.</p>
            <dl>
              {scoring.map(signal => (
                <div key={signal.key}>
                  <dt>{signal.label}</dt>
                  <dd>
                    <div className={styles.methodTrack} aria-hidden><span style={{ width: `${defaultWeights[signal.key] * 100}%` }} /></div>
                    <strong>{Math.round(defaultWeights[signal.key] * 100)}%</strong>
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section id="faq" className={styles.details} aria-labelledby="faq-heading">
          <aside id="privacy" className={styles.privacy}>
            <span className={styles.workflowIcon}><LockKeyhole size={22} strokeWidth={1.8} aria-hidden /></span>
            <h2>Your papers and privacy</h2>
            <p>Your uploads live in your account workspace. Relevant extracted content is sent to Adaption for analysis.</p>
            <p>You can remove your uploaded files and associated workspace data from ExamLens. Adaption handles its own service data under its privacy policy.</p>
            <a href="https://adaptionlabs.ai/privacy-policy" className={styles.textLink}>Adaption privacy policy <ArrowUpRight size={15} aria-hidden /></a>
          </aside>
          <div>
            <div className={styles.faqHeading}>
              <CircleHelp size={18} aria-hidden />
              <h2 id="faq-heading">Frequently asked questions</h2>
            </div>
            {faq.map(({ question, answer }) => (
              <details className={styles.faqItem} key={question}>
                <summary>{question}<ChevronDown size={18} aria-hidden /></summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section className={styles.closing} aria-labelledby="closing-heading">
          <div>
            <h2 id="closing-heading">Know what matters before your next exam.</h2>
            <p>Start with your own papers or explore the synthetic demo.</p>
          </div>
          <Link className={styles.primary} href="/sign-in?mode=signup">Create a workspace <ArrowRight size={18} aria-hidden /></Link>
        </section>
      </main>

      <footer className={styles.footer}>
        <div>
          <Brand className={styles.brand} />
          <p>Built by IR Interactive Studios</p>
        </div>
        <nav aria-label="Footer navigation">
          <a href="#privacy">Privacy</a>
          <Link href="/demo">Demo</Link>
          <a href="#landing-top">Back to top <ArrowUp size={14} aria-hidden /></a>
        </nav>
      </footer>
    </div>
  );
}
