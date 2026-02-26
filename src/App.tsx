import { useMemo, useState } from "react";

type Screen = "SETUP_CHARACTER" | "SETUP_DECK" | "BATTLE";
type Action = "ATTACK" | "GUARD" | "WAIT";
type MonsterType = "A" | "B";
type Phase = "PLANNING" | "RESOLVING";
type CharacterId = "BALANCED" | "TANK" | "STRIKER";
type CardId = "POWER_STRIKE" | "BRACE" | "PARRY";
type MonsterIntent =
  | { type: "ATK"; value: number }
  | { type: "GUARD" }
  | { type: "WAIT" };

type CharacterConfig = {
  id: CharacterId;
  name: string;
  hpMax: number;
  staminaMax: number;
  attackBase: number;
  guardBlock: number;
};

type CardConfig = {
  id: CardId;
  name: string;
  description: string;
};

type StageConfig = {
  stage: number;
  maxHp: number;
  monsterName: string;
  monsterType: MonsterType;
  hint: string;
  patterns: MonsterIntent[][];
};

type ResolveStepState = {
  playerHp: number;
  monsterHp: number;
  plan: (Action | null)[];
  slotCards: (CardId | null)[];
  pattern: MonsterIntent[];
  monsterType: MonsterType;
  attackBase: number;
  guardBlock: number;
};

type ResolveStepResult = {
  nextState: {
    playerHp: number;
    monsterHp: number;
  };
  playerHpDelta: number;
  monsterHpDelta: number;
  logLines: string[];
};

const PLAN_SLOTS = 5;
const EMPTY_PLAN: (Action | null)[] = Array.from(
  { length: PLAN_SLOTS },
  () => null,
);
const EMPTY_CARD_SLOTS: (CardId | null)[] = Array.from(
  { length: PLAN_SLOTS },
  () => null,
);

const CHARACTERS: CharacterConfig[] = [
  {
    id: "BALANCED",
    name: "Balanced",
    hpMax: 14,
    staminaMax: 3,
    attackBase: 2,
    guardBlock: 2,
  },
  {
    id: "TANK",
    name: "Tank",
    hpMax: 16,
    staminaMax: 3,
    attackBase: 2,
    guardBlock: 3,
  },
  {
    id: "STRIKER",
    name: "Striker",
    hpMax: 12,
    staminaMax: 4,
    attackBase: 3,
    guardBlock: 2,
  },
];

const BASIC_CARDS: CardConfig[] = [
  {
    id: "POWER_STRIKE",
    name: "Power Strike",
    description: "Costs 1 stamina when used; adds +1 attack to that slot.",
  },
  {
    id: "BRACE",
    name: "Brace",
    description: "Costs 1 stamina when used; adds +1 guard block to that slot.",
  },
  {
    id: "PARRY",
    name: "Parry",
    description:
      "Costs 1 stamina when used; if you GUARD vs monster ATK in the same slot, reflect 1 damage to monster.",
  },
];

const STAGES: StageConfig[] = [
  {
    stage: 1,
    maxHp: 10,
    monsterName: "Monster A",
    monsterType: "A",
    hint: "Monster A counters when you ATTACK into its GUARD.",
    patterns: [
      [
        { type: "ATK", value: 1 },
        { type: "ATK", value: 1 },
        { type: "GUARD" },
        { type: "ATK", value: 2 },
        { type: "ATK", value: 1 },
      ],
      [
        { type: "ATK", value: 1 },
        { type: "GUARD" },
        { type: "ATK", value: 1 },
        { type: "GUARD" },
        { type: "ATK", value: 2 },
      ],
    ],
  },
  {
    stage: 2,
    maxHp: 12,
    monsterName: "Monster B",
    monsterType: "B",
    hint: "Monster B grants +1 ATK on Clash (ATTACK vs ATK).",
    patterns: [
      [
        { type: "ATK", value: 1 },
        { type: "ATK", value: 2 },
        { type: "ATK", value: 1 },
        { type: "GUARD" },
        { type: "ATK", value: 2 },
      ],
      [
        { type: "GUARD" },
        { type: "ATK", value: 1 },
        { type: "ATK", value: 2 },
        { type: "ATK", value: 1 },
        { type: "GUARD" },
      ],
    ],
  },
];

const ACTION_COST: Record<Action, number> = {
  ATTACK: 1,
  GUARD: 1,
  WAIT: 0,
};
const CARD_COST = 1;

const ACTION_LABELS: Record<Action, string> = {
  ATTACK: "Attack",
  GUARD: "Guard",
  WAIT: "Wait",
};

const formatIntent = (intent: MonsterIntent): string => {
  if (intent.type === "ATK") {
    return `ATK(${intent.value})`;
  }
  return intent.type;
};

const getRandomPatternIndex = (patternCount: number): number =>
  Math.floor(Math.random() * patternCount);

const getMonsterAttack = (intent: MonsterIntent): number =>
  intent.type === "ATK" ? intent.value : 0;

const getPlayerStatsForAction = (
  action: Action | null,
  attackBase: number,
  guardBlock: number,
): { playerAtk: number; playerBlock: number } => {
  if (action === "ATTACK") {
    return { playerAtk: attackBase, playerBlock: 0 };
  }
  if (action === "GUARD") {
    return { playerAtk: 0, playerBlock: guardBlock };
  }
  return { playerAtk: 0, playerBlock: 0 };
};

const resolveOneStep = (
  state: ResolveStepState,
  stepIndex: number,
): ResolveStepResult => {
  const playerAction = state.plan[stepIndex] ?? "WAIT";
  const selectedCard = state.slotCards[stepIndex];
  const monsterIntent = state.pattern[stepIndex];
  let { playerBlock } = getPlayerStatsForAction(
    playerAction,
    state.attackBase,
    state.guardBlock,
  );
  let { playerAtk } = getPlayerStatsForAction(
    playerAction,
    state.attackBase,
    state.guardBlock,
  );
  let counterDamage = 0;
  const monsterAtk = getMonsterAttack(monsterIntent);
  const monsterIsGuarding = monsterIntent.type === "GUARD";

  if (state.monsterType === "A" && monsterIsGuarding && playerAction === "ATTACK") {
    counterDamage = 1;
  }

  if (state.monsterType === "B" && playerAction === "ATTACK" && monsterIntent.type === "ATK") {
    playerAtk += 1;
  }

  const cardTriggerLogs: string[] = [];
  if (selectedCard === "POWER_STRIKE" && playerAction === "ATTACK") {
    playerAtk += 1;
    cardTriggerLogs.push(`S${stepIndex + 1}: Power Strike triggered (+1 ATK).`);
  }
  if (selectedCard === "BRACE" && playerAction === "GUARD") {
    playerBlock += 1;
    cardTriggerLogs.push(`S${stepIndex + 1}: Brace triggered (+1 Guard).`);
  }

  const damageToPlayer = Math.max(0, monsterAtk - playerBlock) + counterDamage;
  const damageToMonster = monsterIsGuarding ? 0 : playerAtk;
  const nextPlayerHp = Math.max(0, state.playerHp - damageToPlayer);
  let nextMonsterHp = Math.max(0, state.monsterHp - damageToMonster);

  if (selectedCard === "PARRY" && playerAction === "GUARD" && monsterIntent.type === "ATK") {
    nextMonsterHp = Math.max(0, nextMonsterHp - 1);
    cardTriggerLogs.push(`S${stepIndex + 1}: Parry triggered (reflect 1).`);
  }

  return {
    nextState: {
      playerHp: nextPlayerHp,
      monsterHp: nextMonsterHp,
    },
    playerHpDelta: state.playerHp - nextPlayerHp,
    monsterHpDelta: state.monsterHp - nextMonsterHp,
    logLines: [
      `S${stepIndex + 1}: You ${playerAction}, Monster ${formatIntent(monsterIntent)} -> -${damageToPlayer} HP you, -${state.monsterHp - nextMonsterHp} HP monster`,
      ...cardTriggerLogs,
    ],
  };
};

const sanitizePlanToStamina = (candidatePlan: Action[], staminaMax: number): Action[] => {
  const nextPlan = [...candidatePlan];
  let used = nextPlan.reduce((sum, action) => sum + ACTION_COST[action], 0);
  for (let i = nextPlan.length - 1; i >= 0 && used > staminaMax; i -= 1) {
    if (ACTION_COST[nextPlan[i]] > 0) {
      used -= ACTION_COST[nextPlan[i]];
      nextPlan[i] = "WAIT";
    }
  }
  return nextPlan;
};

function App() {
  const defaultCharacter = CHARACTERS[0];
  const [screen, setScreen] = useState<Screen>("SETUP_CHARACTER");
  const [selectedCharacterId, setSelectedCharacterId] = useState<CharacterId>("BALANCED");
  const [character, setCharacter] = useState<CharacterConfig>(defaultCharacter);
  const [selectedDeckIds, setSelectedDeckIds] = useState<CardId[]>([]);
  const [deck, setDeck] = useState<CardConfig[]>([]);

  const [stageIndex, setStageIndex] = useState(0);
  const [playerHp, setPlayerHp] = useState(defaultCharacter.hpMax);
  const [monsterHp, setMonsterHp] = useState(STAGES[0].maxHp);
  const [staminaMax, setStaminaMax] = useState(defaultCharacter.staminaMax);
  const [stamina, setStamina] = useState(defaultCharacter.staminaMax);
  const [plan, setPlan] = useState<(Action | null)[]>([...EMPTY_PLAN]);
  const [slotCards, setSlotCards] = useState<(CardId | null)[]>([...EMPTY_CARD_SLOTS]);
  const [monsterPatternIndex, setMonsterPatternIndex] = useState(
    getRandomPatternIndex(STAGES[0].patterns.length),
  );
  const [combatLog, setCombatLog] = useState<string[]>([
    "Battle started. Set your 5-slot plan and resolve.",
  ]);
  const [turnLog, setTurnLog] = useState<string[]>([]);
  const [phase, setPhase] = useState<Phase>("PLANNING");
  const [stepIndex, setStepIndex] = useState(0);
  const [turnStartPlayerHp, setTurnStartPlayerHp] = useState(defaultCharacter.hpMax);
  const [turnStartMonsterHp, setTurnStartMonsterHp] = useState(STAGES[0].maxHp);
  const [stageClearReady, setStageClearReady] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const [gameWon, setGameWon] = useState(false);

  const selectedCharacter = useMemo(
    () => CHARACTERS.find((c) => c.id === selectedCharacterId) ?? defaultCharacter,
    [selectedCharacterId],
  );
  const selectedDeck = useMemo(
    () => BASIC_CARDS.filter((card) => selectedDeckIds.includes(card.id)),
    [selectedDeckIds],
  );

  const currentStage = STAGES[stageIndex];
  const currentPattern = currentStage.patterns[monsterPatternIndex];

  const staminaUsed = useMemo(
    () => {
      const actionUse = plan.reduce((total, action) => {
        if (!action) {
          return total;
        }
        return total + ACTION_COST[action];
      }, 0);
      const cardUse = slotCards.reduce(
        (total, cardId) => total + (cardId ? CARD_COST : 0),
        0,
      );
      return actionUse + cardUse;
    },
    [plan, slotCards],
  );

  const resetRunState = (runCharacter: CharacterConfig) => {
    setStageIndex(0);
    setPlayerHp(runCharacter.hpMax);
    setMonsterHp(STAGES[0].maxHp);
    setStaminaMax(runCharacter.staminaMax);
    setStamina(runCharacter.staminaMax);
    setPlan([...EMPTY_PLAN]);
    setSlotCards([...EMPTY_CARD_SLOTS]);
    setMonsterPatternIndex(getRandomPatternIndex(STAGES[0].patterns.length));
    setCombatLog(["Battle started. Set your 5-slot plan and resolve."]);
    setTurnLog([]);
    setPhase("PLANNING");
    setStepIndex(0);
    setTurnStartPlayerHp(runCharacter.hpMax);
    setTurnStartMonsterHp(STAGES[0].maxHp);
    setStageClearReady(false);
    setGameOver(false);
    setGameWon(false);
  };

  const goToDeckSetup = () => {
    setScreen("SETUP_DECK");
  };

  const toggleDeckCard = (cardId: CardId) => {
    setSelectedDeckIds((prev) => {
      if (prev.includes(cardId)) {
        return prev.filter((id) => id !== cardId);
      }
      if (prev.length >= 2) {
        return prev;
      }
      return [...prev, cardId];
    });
  };

  const startRun = () => {
    if (selectedDeck.length !== 2) {
      return;
    }
    setCharacter(selectedCharacter);
    setDeck(selectedDeck);
    resetRunState(selectedCharacter);
    setScreen("BATTLE");
  };

  const backToSetup = () => {
    resetRunState(character);
    setScreen("SETUP_CHARACTER");
  };

  const canSelectAction = (slotIndex: number, action: Action): boolean => {
    if (gameOver || stageClearReady || gameWon || phase === "RESOLVING") {
      return false;
    }
    const currentAction = plan[slotIndex];
    const currentCost = currentAction ? ACTION_COST[currentAction] : 0;
    const nextCost = ACTION_COST[action];
    return staminaUsed - currentCost + nextCost <= staminaMax;
  };

  const selectAction = (slotIndex: number, action: Action) => {
    if (!canSelectAction(slotIndex, action)) {
      return;
    }
    setPlan((prev) => {
      const next = [...prev];
      next[slotIndex] = action;
      const actionUse = next.reduce(
        (sum, nextAction) => sum + (nextAction ? ACTION_COST[nextAction] : 0),
        0,
      );
      const cardUse = slotCards.reduce(
        (sum, cardId) => sum + (cardId ? CARD_COST : 0),
        0,
      );
      setStamina(staminaMax - (actionUse + cardUse));
      return next;
    });
  };

  const selectCardForSlot = (slotIndex: number, cardId: CardId | null) => {
    if (phase === "RESOLVING" || gameOver || stageClearReady || gameWon) {
      return;
    }

    const cardSlotInUse = slotCards.findIndex((value) => value !== null);
    if (cardId !== null && cardSlotInUse !== -1 && cardSlotInUse !== slotIndex) {
      return;
    }

    setSlotCards((prev) => {
      const next = [...prev];
      next[slotIndex] = cardId;
      const actionUse = plan.reduce(
        (sum, action) => sum + (action ? ACTION_COST[action] : 0),
        0,
      );
      const cardUse = next.reduce(
        (sum, selectedCardId) => sum + (selectedCardId ? CARD_COST : 0),
        0,
      );
      if (actionUse + cardUse > staminaMax) {
        return prev;
      }
      setStamina(staminaMax - (actionUse + cardUse));
      return next;
    });
  };

  const resetTurn = () => {
    if (
      gameOver ||
      stageClearReady ||
      gameWon ||
      !(phase === "PLANNING" || (phase === "RESOLVING" && stepIndex === 0))
    ) {
      return;
    }
    setPlan([...EMPTY_PLAN]);
    setSlotCards([...EMPTY_CARD_SLOTS]);
    setTurnLog([]);
    setStepIndex(0);
    setPhase("PLANNING");
    setStamina(staminaMax);
    setTurnStartPlayerHp(playerHp);
    setTurnStartMonsterHp(monsterHp);
  };

  const finalizeTurn = (
    resolvedPlayerHp: number,
    resolvedMonsterHp: number,
    completedTurnLog: string[],
  ) => {
    const playerLost = turnStartPlayerHp - resolvedPlayerHp;
    const monsterLost = turnStartMonsterHp - resolvedMonsterHp;
    setCombatLog((prev) => [
      ...prev,
      ...completedTurnLog,
      `Turn Summary: Player -${playerLost} HP, Monster -${monsterLost} HP`,
    ]);
    setTurnLog([]);
  };

  const finishTurn = (
    resolvedPlayerHp: number,
    resolvedMonsterHp: number,
    completedTurnLog: string[],
  ) => {
    finalizeTurn(resolvedPlayerHp, resolvedMonsterHp, completedTurnLog);
    const defeatedMonster = resolvedMonsterHp <= 0;
    const defeatedPlayer = resolvedPlayerHp <= 0;

    setPlan([...EMPTY_PLAN]);
    setSlotCards([...EMPTY_CARD_SLOTS]);
    setStamina(staminaMax);
    setMonsterPatternIndex(getRandomPatternIndex(currentStage.patterns.length));
    setPhase("PLANNING");
    setStepIndex(0);

    if (defeatedPlayer) {
      setGameOver(true);
    }

    if (defeatedMonster && !defeatedPlayer) {
      if (stageIndex >= STAGES.length - 1) {
        setGameWon(true);
      } else {
        setStageClearReady(true);
      }
    }
  };

  const resolveNextStep = () => {
    if (gameOver || stageClearReady || gameWon || stepIndex >= PLAN_SLOTS) {
      return;
    }

    const stepResult = resolveOneStep(
      {
        playerHp,
        monsterHp,
        plan,
        slotCards,
        pattern: currentPattern,
        monsterType: currentStage.monsterType,
        attackBase: character.attackBase,
        guardBlock: character.guardBlock,
      },
      stepIndex,
    );

    const nextStep = stepIndex + 1;
    const nextTurnLog = [...turnLog, ...stepResult.logLines];

    if (phase === "PLANNING") {
      setPhase("RESOLVING");
      setTurnStartPlayerHp(playerHp);
      setTurnStartMonsterHp(monsterHp);
    }

    setPlayerHp(stepResult.nextState.playerHp);
    setMonsterHp(stepResult.nextState.monsterHp);
    setStepIndex(nextStep);
    setTurnLog(nextTurnLog);

    if (nextStep >= PLAN_SLOTS) {
      finishTurn(stepResult.nextState.playerHp, stepResult.nextState.monsterHp, nextTurnLog);
    }
  };

  const autoResolve = () => {
    if (gameOver || stageClearReady || gameWon || stepIndex >= PLAN_SLOTS) {
      return;
    }

    if (phase === "PLANNING") {
      setPhase("RESOLVING");
      setTurnStartPlayerHp(playerHp);
      setTurnStartMonsterHp(monsterHp);
    }

    let step = stepIndex;
    let nextPlayerHp = playerHp;
    let nextMonsterHp = monsterHp;
    const autoLines: string[] = [];

    while (step < PLAN_SLOTS) {
      const result = resolveOneStep(
        {
          playerHp: nextPlayerHp,
          monsterHp: nextMonsterHp,
          plan,
          slotCards,
          pattern: currentPattern,
          monsterType: currentStage.monsterType,
          attackBase: character.attackBase,
          guardBlock: character.guardBlock,
        },
        step,
      );
      nextPlayerHp = result.nextState.playerHp;
      nextMonsterHp = result.nextState.monsterHp;
      autoLines.push(...result.logLines);
      step += 1;
    }

    setPlayerHp(nextPlayerHp);
    setMonsterHp(nextMonsterHp);
    setStepIndex(step);
    const nextTurnLog = [...turnLog, ...autoLines];
    setTurnLog(nextTurnLog);
    finishTurn(nextPlayerHp, nextMonsterHp, nextTurnLog);
  };

  const goToNextStage = () => {
    const nextStageIndex = stageIndex + 1;
    const nextStage = STAGES[nextStageIndex];
    const nextPatternIndex = getRandomPatternIndex(nextStage.patterns.length);

    setStageIndex(nextStageIndex);
    setMonsterHp(nextStage.maxHp);
    setMonsterPatternIndex(nextPatternIndex);
    setPlan([...EMPTY_PLAN]);
    setSlotCards([...EMPTY_CARD_SLOTS]);
    setStamina(staminaMax);
    setStageClearReady(false);
    setTurnLog([]);
    setStepIndex(0);
    setPhase("PLANNING");
    setTurnStartPlayerHp(playerHp);
    setTurnStartMonsterHp(nextStage.maxHp);
    setCombatLog((prev) => [
      ...prev,
      `Stage ${currentStage.stage} clear. Entering Stage ${nextStage.stage}: ${nextStage.monsterName}.`,
    ]);
  };

  const restartGame = () => {
    resetRunState(character);
  };

  const applyAutofill = (preset: Action[]) => {
    if (phase !== "PLANNING" || gameOver || stageClearReady || gameWon) {
      return;
    }
    const cardUsed = slotCards.reduce((sum, cardId) => sum + (cardId ? CARD_COST : 0), 0);
    const adjusted = sanitizePlanToStamina(preset, staminaMax - cardUsed);
    setPlan(adjusted);
    const actionUsed = adjusted.reduce((sum, action) => sum + ACTION_COST[action], 0);
    const used = actionUsed + cardUsed;
    setStamina(staminaMax - used);
  };

  const fillAllAttack = () => applyAutofill(Array.from({ length: PLAN_SLOTS }, () => "ATTACK"));
  const fillAllGuard = () => applyAutofill(Array.from({ length: PLAN_SLOTS }, () => "GUARD"));
  const fillSafe = () => applyAutofill(["GUARD", "GUARD", "WAIT", "ATTACK", "WAIT"]);

  const activeSlotIndex = phase === "RESOLVING" ? Math.min(stepIndex, PLAN_SLOTS - 1) : -1;

  if (screen === "SETUP_CHARACTER") {
    return (
      <main className="battle-page">
        <h1>Character Setup</h1>
        <section className="panel">
          <h2>Select Character</h2>
          <div className="slots-grid">
            {CHARACTERS.map((option) => (
              <label
                key={option.id}
                className={`slot character-card ${selectedCharacterId === option.id ? "active-slot" : ""}`}
              >
                <input
                  type="radio"
                  name="character"
                  checked={selectedCharacterId === option.id}
                  onChange={() => setSelectedCharacterId(option.id)}
                />
                <strong>{option.name}</strong>
                <span>HP Max: {option.hpMax}</span>
                <span>Stamina Max: {option.staminaMax}</span>
                <span>Attack Base: {option.attackBase}</span>
                <span>Guard Block: {option.guardBlock}</span>
              </label>
            ))}
          </div>
        </section>

        <section className="panel">
          <h2>Selected Stats</h2>
          <p>
            <strong>{selectedCharacter.name}</strong>: HP {selectedCharacter.hpMax}, Stamina {selectedCharacter.staminaMax}, Attack {selectedCharacter.attackBase}, Guard {selectedCharacter.guardBlock}
          </p>
          <button type="button" onClick={goToDeckSetup}>
            Next: Deck Setup
          </button>
        </section>
      </main>
    );
  }

  if (screen === "SETUP_DECK") {
    return (
      <main className="battle-page">
        <h1>Deck Setup</h1>
        <section className="panel">
          <h2>Pick 2 Cards</h2>
          <p className="subtle">Selected: {selectedDeck.length}/2</p>
          <div className="slots-grid">
            {BASIC_CARDS.map((card) => {
              const isChecked = selectedDeckIds.includes(card.id);
              const disableUnchecked = !isChecked && selectedDeckIds.length >= 2;
              return (
                <label
                  key={card.id}
                  className={`slot character-card ${isChecked ? "active-slot" : ""}`}
                >
                  <input
                    type="checkbox"
                    checked={isChecked}
                    disabled={disableUnchecked}
                    onChange={() => toggleDeckCard(card.id)}
                  />
                  <strong>{card.name}</strong>
                  <span>{card.description}</span>
                </label>
              );
            })}
          </div>
        </section>
        <section className="panel">
          <h2>Run Setup</h2>
          <p>
            <strong>Character:</strong> {selectedCharacter.name}
          </p>
          <p>
            <strong>Deck:</strong>{" "}
            {selectedDeck.length === 0
              ? "None"
              : selectedDeck.map((card) => card.name).join(", ")}
          </p>
          <div className="controls">
            <button type="button" className="secondary" onClick={() => setScreen("SETUP_CHARACTER")}>
              Back
            </button>
            <button type="button" onClick={startRun} disabled={selectedDeck.length !== 2}>
              Start Run
            </button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="battle-page">
      <h1>Battle Screen MVP</h1>

      <section className="panel hud">
        <h2>HUD</h2>
        <div className="hud-grid">
          <p>
            <strong>Character:</strong> {character.name}
          </p>
          <p>
            <strong>Deck:</strong> {deck.map((card) => card.name).join(", ")}
          </p>
          <p>
            <strong>Stage:</strong> {currentStage.stage}/{STAGES.length}
          </p>
          <p>
            <strong>Player HP:</strong> {playerHp}/{character.hpMax}
          </p>
          <p>
            <strong>Monster:</strong> {currentStage.monsterName}
          </p>
          <p>
            <strong>Monster HP:</strong> {monsterHp}/{currentStage.maxHp}
          </p>
          <p>
            <strong>Stamina:</strong> {stamina}/{staminaMax}
          </p>
          <p>
            <strong>Used:</strong> {staminaUsed}/{staminaMax}
          </p>
          {phase === "RESOLVING" && (
            <p>
              <strong>Step:</strong> {Math.min(stepIndex + 1, PLAN_SLOTS)}/{PLAN_SLOTS}
            </p>
          )}
        </div>
        <div className="controls">
          <button type="button" className="secondary" onClick={backToSetup}>
            Back to Setup
          </button>
        </div>
      </section>

      <section className="panel">
        <p className="subtle">
          <strong>Stage Hint:</strong> {currentStage.hint}
        </p>
      </section>

      <section className="panel">
        <h2>Monster Intent Preview</h2>
        <div className="slots-grid intent-grid">
          {currentPattern.map((intent, i) => (
            <div
              className={`slot ${i === activeSlotIndex ? "active-slot" : ""}`}
              key={`intent-${i}`}
            >
              <span className="slot-label">Slot {i + 1}</span>
              <strong>{formatIntent(intent)}</strong>
            </div>
          ))}
        </div>
      </section>

      <section className="panel">
        <h2>Player Plan</h2>
        <p className="subtle">Attack and Guard cost 1 stamina. Wait costs 0.</p>
        <div className="controls">
          <button
            type="button"
            onClick={fillAllAttack}
            disabled={phase !== "PLANNING" || gameOver || stageClearReady || gameWon}
          >
            All Attack
          </button>
          <button
            type="button"
            onClick={fillAllGuard}
            disabled={phase !== "PLANNING" || gameOver || stageClearReady || gameWon}
          >
            All Guard
          </button>
          <button
            type="button"
            onClick={fillSafe}
            disabled={phase !== "PLANNING" || gameOver || stageClearReady || gameWon}
          >
            Safe
          </button>
        </div>
        <div className="slots-grid">
          {plan.map((selectedAction, slotIdx) => (
            <div
              className={`slot ${slotIdx === activeSlotIndex ? "active-slot" : ""}`}
              key={`plan-${slotIdx}`}
            >
              <span className="slot-label">Slot {slotIdx + 1}</span>
              <p className="slot-cost">Cost: {ACTION_COST[selectedAction ?? "WAIT"]}</p>
              <label className="slot-label" htmlFor={`card-slot-${slotIdx}`}>
                Card
              </label>
              <select
                id={`card-slot-${slotIdx}`}
                value={slotCards[slotIdx] ?? ""}
                onChange={(event) =>
                  selectCardForSlot(
                    slotIdx,
                    event.target.value === "" ? null : (event.target.value as CardId),
                  )
                }
                disabled={
                  phase === "RESOLVING" ||
                  gameOver ||
                  stageClearReady ||
                  gameWon ||
                  (slotCards.findIndex((value) => value !== null) !== -1 &&
                    slotCards.findIndex((value) => value !== null) !== slotIdx &&
                    slotCards[slotIdx] === null)
                }
              >
                <option value="">None</option>
                {deck.map((card) => (
                  <option key={card.id} value={card.id}>
                    {card.name} (+1 cost)
                  </option>
                ))}
              </select>
              <p className="selected">
                Selected: <strong>{selectedAction ?? "None"}</strong>
              </p>
              <div className="action-row">
                {(Object.keys(ACTION_LABELS) as Action[]).map((action) => {
                  const isSelected = selectedAction === action;
                  const disabled = !canSelectAction(slotIdx, action);
                  return (
                    <button
                      key={`${slotIdx}-${action}`}
                      type="button"
                      className={isSelected ? "selected-btn" : ""}
                      onClick={() => selectAction(slotIdx, action)}
                      disabled={disabled}
                    >
                      {ACTION_LABELS[action]}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        <div className="controls">
          <button
            type="button"
            onClick={resolveNextStep}
            disabled={gameOver || stageClearReady || gameWon || stepIndex >= PLAN_SLOTS}
          >
            Next Step
          </button>
          <button
            type="button"
            onClick={autoResolve}
            disabled={gameOver || stageClearReady || gameWon || stepIndex >= PLAN_SLOTS}
          >
            Auto Resolve
          </button>
          <button
            type="button"
            onClick={resetTurn}
            className="secondary"
            disabled={
              gameOver ||
              stageClearReady ||
              gameWon ||
              !(phase === "PLANNING" || (phase === "RESOLVING" && stepIndex === 0))
            }
          >
            Reset Turn
          </button>
        </div>
      </section>

      <section className="panel">
        <h2>Combat Log</h2>
        {turnLog.length > 0 && (
          <p className="subtle">Current turn: {turnLog.length}/5 steps resolved</p>
        )}
        <div className="log-box">
          {combatLog.length === 0 && turnLog.length === 0 ? (
            <p className="subtle">No log entries yet.</p>
          ) : (
            <ul>
              {turnLog.map((line, i) => (
                <li key={`turn-log-${i}`}>{line}</li>
              ))}
              {combatLog.map((line, i) => (
                <li key={`log-${i}`}>{line}</li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {stageClearReady && (
        <div className="overlay">
          <div className="overlay-card">
            <h2>Stage Clear</h2>
            <p>{currentStage.monsterName} defeated.</p>
            <button type="button" onClick={goToNextStage}>
              Next Stage
            </button>
          </div>
        </div>
      )}

      {gameOver && (
        <div className="overlay">
          <div className="overlay-card">
            <h2>Game Over</h2>
            <p>Your HP dropped to 0.</p>
            <button type="button" onClick={restartGame}>
              Restart
            </button>
          </div>
        </div>
      )}

      {gameWon && (
        <div className="overlay">
          <div className="overlay-card">
            <h2>Victory</h2>
            <p>All stages cleared.</p>
            <button type="button" onClick={restartGame}>
              Restart
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

export default App;
