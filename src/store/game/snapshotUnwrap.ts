export function readRoomPlayerState(
  raw: Record<string, any>,
  playerId: string,
  matchId: string,
): Record<string, any> | null {
  const state = unwrapOnlineRoomState(raw);
  const privateState = state._privateState;
  if (state.matchId !== matchId || !Array.isArray(state.seats) || state.seats.length === 0 ||
      !state.seats.every((seat: unknown) => seat && typeof seat === 'object' && 'seatIndex' in seat) ||
      !['betting', 'playing', 'dealer_turn', 'settled'].includes(state.phase) ||
      state.self?.playerId !== playerId || privateState?.playerId !== playerId) return null;
  if (privateState.walletStatus === 'pending' || privateState.walletStatus === 'in_use') {
    return privateState.walletCoins === null ? state : null;
  }
  if ((privateState.walletStatus !== undefined && privateState.walletStatus !== 'ready') ||
      !Number.isFinite(privateState.walletCoins) || privateState.walletCoins < 0) return null;
  return state;
}

export function unwrapOnlineRoomState(
  raw: Record<string, any> | null | undefined
): Record<string, any> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};

  let base: Record<string, any> = { ...raw };
  if (raw.publicState && typeof raw.publicState === 'object' && !Array.isArray(raw.publicState)) {
    base = { ...raw, ...(raw.publicState as Record<string, any>) };
  } else if (raw.state && typeof raw.state === 'object' && !Array.isArray(raw.state)) {
    return unwrapOnlineRoomState(raw.state as Record<string, any>);
  } else if (
    raw.data &&
    typeof raw.data === 'object' &&
    !Array.isArray(raw.data) &&
    Array.isArray((raw.data as any).seats)
  ) {
    base = { ...raw, ...(raw.data as Record<string, any>) };
  }

  const selfObj =
    raw.self && typeof raw.self === 'object' ? (raw.self as Record<string, any>) : null;
  const selfPlayerId =
    (typeof selfObj?.playerId === 'string' && selfObj.playerId) ||
    (typeof raw.playerId === 'string' && raw.playerId) ||
    undefined;
  const privateState =
    (selfObj?.privateState && typeof selfObj.privateState === 'object'
      ? (selfObj.privateState as Record<string, any>)
      : null) ||
    (raw.privateState && typeof raw.privateState === 'object'
      ? (raw.privateState as Record<string, any>)
      : null) ||
    (selfPlayerId &&
    raw.privateStates &&
    typeof raw.privateStates === 'object' &&
    typeof (raw.privateStates as Record<string, any>)[selfPlayerId] === 'object'
      ? ((raw.privateStates as Record<string, any>)[selfPlayerId] as Record<string, any>)
      : null);

  if (privateState) {
    const pid =
      (typeof privateState.playerId === 'string' && privateState.playerId) || selfPlayerId;
    if (pid) {
      const nextBalances = {
        ...(base.balances && typeof base.balances === 'object' ? base.balances : {}),
      };
      const nextWalletCoins = {
        ...(base.walletCoins && typeof base.walletCoins === 'object' ? base.walletCoins : {}),
      };
      if (typeof privateState.balance === 'number') nextBalances[pid] = privateState.balance;
      if (typeof privateState.walletCoins === 'number') {
        nextWalletCoins[pid] = privateState.walletCoins;
      }
      base = {
        ...base,
        balances: nextBalances,
        walletCoins: nextWalletCoins,
        _privateState: privateState,
      };
      if (typeof privateState.durableWalletLoaded === 'boolean') {
        base.durableWalletLoadedByPlayer = { [pid]: privateState.durableWalletLoaded };
      }
      if (Object.hasOwn(privateState, 'lastDailyClaimDay')) {
        base.lastDailyClaimDayByPlayer = { [pid]: privateState.lastDailyClaimDay };
      }
      if (Object.hasOwn(privateState, 'lastDailyClaimAtMs')) {
        base.lastDailyClaimAtMsByPlayer = { [pid]: privateState.lastDailyClaimAtMs };
      }
      if (typeof privateState.serverTimeMs === 'number' && Number.isSafeInteger(privateState.serverTimeMs) && privateState.serverTimeMs > 0) {
        base.lastServerTimeMs = privateState.serverTimeMs;
      }
      if (privateState.tableBalances && base.customTables) {
        base.customTables = { ...base.customTables };
        for (const [tableId, balance] of Object.entries(privateState.tableBalances)) {
          const table = base.customTables[tableId];
          if (table && typeof balance === 'number') {
            base.customTables[tableId] = { ...table, balances: { ...table.balances, [pid]: balance } };
          }
        }
      }
    }

    if (Array.isArray(privateState.mySeats)) {
      const primarySeatMap = new Map<number, any>();
      const customSeatMap = new Map<string, Map<number, any>>();
      for (const ms of privateState.mySeats) {
        if (!ms || typeof ms.seatIndex !== 'number') continue;
        const tid = typeof ms.tableId === 'string' && ms.tableId ? ms.tableId : 'table_1';
        if (tid === 'table_1') {
          primarySeatMap.set(ms.seatIndex, ms);
        } else {
          if (!customSeatMap.has(tid)) customSeatMap.set(tid, new Map());
          customSeatMap.get(tid)!.set(ms.seatIndex, ms);
        }
      }

      const mergePrivateSeat = (s: any, mySeat: any) => {
        if (!mySeat || !s?.hand) return s;
        const privateHoleCards =
          Array.isArray(mySeat.holeCards) && mySeat.holeCards.length > 0
            ? mySeat.holeCards
            : s.hand.cards;
        return {
          ...s,
          hand: {
            ...s.hand,
            cards: privateHoleCards,
            score: typeof mySeat.score === 'number' ? mySeat.score : s.hand.score,
            handRankLabel: mySeat.handRankLabel || s.hand.handRankLabel || '',
            bestFiveKeys:
              Array.isArray(mySeat.bestFiveKeys) && mySeat.bestFiveKeys.length > 0
                ? mySeat.bestFiveKeys
                : s.hand.bestFiveKeys || [],
            bet: typeof mySeat.actualBet === 'number' ? mySeat.actualBet : s.hand.bet,
            sideBets: mySeat.sideBets || s.hand.sideBets,
          },
        };
      };

      if (primarySeatMap.size > 0 && Array.isArray(base.seats)) {
        base = {
          ...base,
          seats: base.seats.map((s: any, idx: number) =>
            mergePrivateSeat(s, primarySeatMap.get(typeof s?.seatIndex === 'number' ? s.seatIndex : idx))
          ),
        };
      }

      if (customSeatMap.size > 0 && base.customTables && typeof base.customTables === 'object') {
        const nextCustomTables = { ...base.customTables };
        for (const [tid, seatMap] of customSeatMap.entries()) {
          const ct = nextCustomTables[tid];
          if (!ct || !Array.isArray(ct.seats)) continue;
          nextCustomTables[tid] = {
            ...ct,
            seats: ct.seats.map((s: any, idx: number) =>
              mergePrivateSeat(s, seatMap.get(typeof s?.seatIndex === 'number' ? s.seatIndex : idx))
            ),
          };
        }
        base = { ...base, customTables: nextCustomTables };
      }
    }

    const guardsByTable = privateState.actionGuardsByTable;
    if (guardsByTable && typeof guardsByTable === 'object' && !Array.isArray(guardsByTable)) {
      const table1Guards = (guardsByTable as Record<string, any>)['table_1'];
      if (table1Guards && typeof table1Guards === 'object') {
        base = { ...base, actionGuards: table1Guards };
      }
      if (base.customTables && typeof base.customTables === 'object') {
        const nextCustomTables = { ...base.customTables };
        for (const [tid, ct] of Object.entries(nextCustomTables)) {
          const subGuards = (guardsByTable as Record<string, any>)[tid];
          if (ct && typeof ct === 'object' && subGuards && typeof subGuards === 'object') {
            nextCustomTables[tid] = { ...(ct as Record<string, any>), actionGuards: subGuards };
          }
        }
        base = { ...base, customTables: nextCustomTables };
      }
    }
  }

  return base;
}
