const STEPS = ['Carrinho', 'Pagamento', 'Confirmação'];

/** `current` é o número da etapa atual. Com `done`, todas aparecem concluídas. */
export default function Steps({ current, done = false }) {
  return (
    <ol className="steps" aria-label="Etapas da compra">
      {STEPS.map((name, i) => {
        const step = i + 1;
        const complete = done || step < current;
        const active = !done && step === current;
        return (
          <li key={name} className={complete ? 'complete' : active ? 'active' : ''} aria-current={active ? 'step' : undefined}>
            <span className="step-number" aria-hidden="true">
              {complete ? '✓' : step}
            </span>
            {name}
            {complete && <span className="sr-only"> (concluída)</span>}
          </li>
        );
      })}
    </ol>
  );
}
