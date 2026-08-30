-- KEYS[1]: panel:{panelId}
-- KEYS[2]: queueKey (e.g., waiting:{roleId}:{roundId} or onhold:{roleId}:{roundId})
-- ARGV[1]: studentId
-- ARGV[2]: queueType ('waiting' or 'onhold')

local panelKey = KEYS[1]
local queueKey = KEYS[2]
local studentId = ARGV[1]
local queueType = ARGV[2]

-- 1. Check if panel is idle
local status = redis.call('HGET', panelKey, 'status')
if status ~= 'idle' then
    return 'ERR_PANEL_BUSY'
end

-- 2. Verify student presence & remove from queue
if queueType == 'waiting' then
    local score = redis.call('ZSCORE', queueKey, studentId)
    if not score then 
        return 'ERR_STUDENT_NOT_WAITING' 
    end
    redis.call('ZREM', queueKey, studentId)
elseif queueType == 'onhold' then
    local isMember = redis.call('SISMEMBER', queueKey, studentId)
    if isMember == 0 then 
        return 'ERR_STUDENT_NOT_WAITING' 
    end
    redis.call('SREM', queueKey, studentId)
else
    return 'ERR_INVALID_QUEUE'
end

-- 3. Mark panel as busy and assign student
redis.call('HSET', panelKey, 'status', 'busy', 'currentStudentId', studentId)

return 'OK'
