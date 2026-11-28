import { Test } from '@nestjs/testing';
import { StatusController } from './status.controller';

it('returns the awake response from the status controller', async () => {
    const testingModule = await Test.createTestingModule({ controllers: [StatusController] }).compile();
    try {
        await expect(testingModule.get(StatusController).wakeUpServer()).resolves.toEqual({ awake: true });
    } finally {
        await testingModule.close();
    }
});
