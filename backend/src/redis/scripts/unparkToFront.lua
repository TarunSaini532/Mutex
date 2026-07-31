-- KEYS[1]: queueKey (e.g., waiting:FullStack:1)
-- ARGV[1]: studentId

local queueKey = KEYS[1]
local studentId = ARGV[1]

-- 1. Get current min score
local minScoreData = redis.call('ZRANGE', queueKey, 0, 0, 'WITHSCORES')

local newScore
if minScoreData and #minScoreData >= 2 then
    newScore = tonumber(minScoreData[2]) - 1
else
    -- Fallback to current timestamp in ms if queue is empty
    local time = redis.call('TIME')
    newScore = tonumber(time[1]) * 1000 + math.floor(tonumber(time[2]) / 1000)
end

-- 2. Insert student at front
redis.call('ZADD', queueKey, newScore, studentId)

return newScore
