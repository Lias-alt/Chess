CREATE UNIQUE INDEX friendship_requests_one_pending_unordered_pair_idx
  ON friendship_requests(
    CASE WHEN requester_id < addressee_id THEN requester_id ELSE addressee_id END,
    CASE WHEN requester_id < addressee_id THEN addressee_id ELSE requester_id END
  ) WHERE status = 'pending';
