-- KEYS[1]: panel:{panelId}
-- ARGV[1]: panelId (Not strictly needed if we just use KEYS[1], but good for logs)

local panelKey = KEYS[1]

-- 1. Check if panel is idle
local status = redis.call('HGET', panelKey, 'status')
if status ~= 'idle' then
    return nil
end

-- 2. Get role and round for the panel
local role = redis.call('HGET', panelKey, 'role')
local round = redis.call('HGET', panelKey, 'round')

if not role or not round then
    return nil
end

-- 3. Pop the next student from the waiting queue
local queueKey = 'waiting:' .. role .. ':' .. round
local popped = redis.call('ZPOPMIN', queueKey)

if not popped or #popped == 0 then
    -- Queue is empty
    return nil
end

local studentId = popped[1]

-- 4. Mark panel as busy and assign student
redis.call('HSET', panelKey, 'status', 'busy', 'currentStudentId', studentId)

return studentId
