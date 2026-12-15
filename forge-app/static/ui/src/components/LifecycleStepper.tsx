import type { AgentState } from '../../../../src/types/diagnostics';

type StepState = 'todo' | 'current' | 'done' | 'failed';

/** Where the agent is in its A2A lifecycle: working -> input-required -> completed. */
export function LifecycleStepper({ state, chosen }: { state: AgentState; chosen?: string | null }) {
  const s: [StepState, StepState, StepState] =
    state === 'working' || state === 'submitted' ? ['current', 'todo', 'todo']
      : state === 'input-required' ? ['done', 'current', 'todo']
      : state === 'completed' ? ['done', 'done', 'done']
      : state === 'failed' ? ['failed', 'todo', 'todo']
      : state === 'canceled' ? ['done', 'failed', 'todo']
      : ['current', 'todo', 'todo'];
  const steps = [
    { title: 'Analyse', hint: state === 'working' || state === 'submitted' ? 'Running drift and cohort tests' : state === 'none' ? 'Start here: Run diagnostics' : 'Model Card, drift, cohorts', tone: 'working' },
    { title: 'Your decision', hint: state === 'input-required' ? 'Waiting for you' : chosen ? `Approved: ${chosen}` : 'Choose A, B or C', tone: 'warning' },
    { title: 'Applied', hint: 'Jira and Confluence updated', tone: '' },
  ];
  return (
    <ol className="ma-stepper" aria-label="ModelAudit progress">
      {steps.map((st, i) => (
        <li key={st.title} className="ma-step" data-state={s[i]} data-tone={s[i] === 'current' ? st.tone : undefined} aria-current={s[i] === 'current' ? 'step' : undefined}>
          <strong>{st.title}</strong>
          <span>{s[i] === 'failed' ? (i === 0 ? 'Failed' : 'Canceled') : st.hint}</span>
        </li>
      ))}
    </ol>
  );
}
