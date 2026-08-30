-- KEYS[1]: panelKey
-- KEYS[2]: nextRoundQueueKey (if it exists, e.g. waiting:FullStack:2. If nil/empty, means no next round)
-- ARGV[1]: expectedStudentId
-- ARGV[2]: result ("pass", "reject")
-- ARGV[3]: interviewerId

local panelKey = KEYS[1]
local nextRoundQueueKey = KEYS[2]
local expectedStudentId = ARGV[1]
local result = ARGV[2]
local interviewerId = ARGV[3]

-- 1. Check if panel is busy with THIS student
local currentStudentId = redis.call('HGET', panelKey, 'currentStudentId')
if currentStudentId ~= expectedStudentId then
    return false -- Invalid state
end

-- Add interviewer to seenBy set for anti-repeat constraint
if interviewerId and interviewerId ~= "" then
    redis.call('SADD', 'student:' .. expectedStudentId .. ':seenBy', interviewerId)
end

-- 2. If pass and next round exists, cascade
if result == 'pass' and nextRoundQueueKey and nextRoundQueueKey ~= "" then
    local time = redis.call('TIME')
    local score = tonumber(time[1]) * 1000 + math.floor(tonumber(time[2]) / 1000)
    redis.call('ZADD', nextRoundQueueKey, score, expectedStudentId)
end

-- 3. Mark panel idle and clear currentStudentId
redis.call('HSET', panelKey, 'status', 'idle')
redis.call('HDEL', panelKey, 'currentStudentId')

return true
