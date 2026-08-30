-- KEYS[1]: panel:{panelId}

local panelKey = KEYS[1]
local currentStatus = redis.call('HGET', panelKey, 'status')

if currentStatus == 'busy' then
    return 'busy'
end

local newStatus = currentStatus == 'paused' and 'idle' or 'paused'
redis.call('HSET', panelKey, 'status', newStatus)

return newStatus
