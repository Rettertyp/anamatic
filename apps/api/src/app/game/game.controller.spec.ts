import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { GameController } from './game.controller';
import { GameService } from './game.service';

it('marks leaderboard games as owned using the authenticated account ID', async () => {
    const playerId = new Types.ObjectId();
    const ownGameId = new Types.ObjectId();
    const otherGameId = new Types.ObjectId();
    const games = [
        { _id: ownGameId, user: { _id: new Types.ObjectId(playerId.toHexString()), name: 'Alex' } },
        { _id: otherGameId, user: { _id: new Types.ObjectId(), name: 'Alex' } },
    ].map((game) => ({ ...game, characters: [], totalScore: 0, words: [] }));

    const module = await Test.createTestingModule({
        controllers: [GameController],
        providers: [{ provide: GameService, useValue: { findGlobalLeaderboard: async () => games } }],
    }).compile();
    try {
        const leaderboard = await module.get(GameController).getLeaderboard({ _id: playerId, name: 'Alex' });
        expect(leaderboard.map(({ _id, isOwnGame }) => ({ _id, isOwnGame }))).toEqual([
            { _id: ownGameId.toHexString(), isOwnGame: true },
            { _id: otherGameId.toHexString(), isOwnGame: false },
        ]);
    } finally {
        await module.close();
    }
});
