import { prisma } from "@/lib/prisma";
import { AuthenticationCreds, AuthenticationState, BufferJSON, initAuthCreds, proto, SignalDataTypeMap } from "@whiskeysockets/baileys";
import { logger } from "@/lib/logger";

/**
 * DB key for an auth item. MySQL's default collation is case-insensitive, but app-state key ids are base64,
 * where "AAAAAFkE" and "AAAAAFke" are different keys: they collided in one row, the wrong key was read back and
 * app-state sync failed ("bad decrypt"), so archive/pin/delete chat never reached the phone. Uppercase letters are
 * escaped so every id maps to a distinct, case-insensitively unique key (ids without uppercase stay as they were).
 */
export const authKey = (type: string, id: string) => `${type}-${id}`.replace(/[A-Z]/g, c => `^${c.toLowerCase()}`);

export const usePrismaAuthState = async (sessionId: string): Promise<{ state: AuthenticationState, saveCreds: () => Promise<void> }> => {
    
    // Helper to read JSON with Buffer handling
    const readData = async (type: string, id: string) => {
        try {
            const key = authKey(type, id);
            const data = await prisma.authState.findUnique({
                where: { sessionId_key: { sessionId, key } }
            });
            if (data && data.value) {
                return JSON.parse(JSON.stringify(data.value), BufferJSON.reviver);
            }
            return null;
        } catch (error) {
            logger.error("Auth", 'Error reading auth state:', error);
            return null;
        }
    };

    // Helper to write data
    const writeData = async (type: string, id: string, data: any) => {
        try {
            const key = authKey(type, id);
            const value = JSON.parse(JSON.stringify(data, BufferJSON.replacer));
            
            await prisma.authState.upsert({
                where: { sessionId_key: { sessionId, key } },
                create: { sessionId, key, value },
                update: { value }
            });
        } catch (error) {
             logger.error("Auth", 'Error writing auth state:', error);
        }
    };

    const removeData = async (type: string, id: string) => {
        try {
            const key = authKey(type, id);
             await prisma.authState.deleteMany({
                where: { sessionId, key }
            });
        } catch (error) {
            // ignore
        }
    }


    const creds: AuthenticationCreds = (await readData('creds', 'me')) || initAuthCreds();

    return {
        state: {
            creds,
            keys: {
                get: async (type, ids) => {
                    const data: { [key: string]: SignalDataTypeMap[typeof type] } = {};
                    if (!ids || ids.length === 0) return data;
                    try {
                        const keyToId = new Map<string, string>();
                        const dbKeys: string[] = [];
                        for (const id of ids) {
                            const k = authKey(type, id);
                            keyToId.set(k, id);
                            dbKeys.push(k);
                        }
                        const rows = await prisma.authState.findMany({
                            where: {
                                sessionId,
                                key: { in: dbKeys },
                            },
                            select: { key: true, value: true },
                        });
                        for (const row of rows) {
                            const id = keyToId.get(row.key);
                            if (!id || !row.value) continue;
                            let value = JSON.parse(JSON.stringify(row.value), BufferJSON.reviver);
                            if (type === 'app-state-sync-key' && value) {
                                value = proto.Message.AppStateSyncKeyData.fromObject(value);
                            }
                            if (value) {
                                data[id] = value;
                            }
                        }
                    } catch (error) {
                        logger.error("Auth", 'Error reading auth state batch:', error);
                    }
                    return data;
                },
                set: async (data) => {
                     const tasks: Promise<void>[] = [];
                    for (const category in data) {
                        const categoryData = data[category as keyof typeof data];
                        if (!categoryData) continue;
                        
                        for (const id in categoryData) {
                            const value = categoryData[id];
                             if (value) {
                                tasks.push(writeData(category, id, value));
                            } else {
                                tasks.push(removeData(category, id));
                            }
                        }
                    }
                    await Promise.all(tasks);
                }
            }
        },
        saveCreds: async () => {
            await writeData('creds', 'me', creds);
        }
    }
}
